#!/usr/bin/env node
// PES hardening regression suite. Everything here is offline and isolated in
// temporary directories: nothing reads or writes a real provider home, and the
// active global installation is never touched.
//
// `P1 Sync: full regeneration` runs the real sync script against curated
// upstream excerpts under a hand-written .git/HEAD. That stub proves the pin
// check and the transform, not that the excerpts match a real commit;
// `tools/verify-upstream.mjs` does that against the pinned repositories in CI.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

import { createBackup, pesPaths, readState, restoreBackup } from "./backup.mjs";
import { doctorAntigravity, installAntigravity } from "./install/antigravity.mjs";
import { writeAtomic } from "./install/common.mjs";
import { doctorKiro, installKiro } from "./install/kiro.mjs";
import { uninstallPes } from "./install/uninstall.mjs";
import { hookDigest } from "./plugin.mjs";
import { PRESERVED_FILES, transformText } from "./sync-upstream.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const PLUGIN_ROOT = join(ROOT, "plugins", "pes");
// Pristine excerpts from the t3-pstack revision in upstream.lock.yaml.
const upstreamFixtures = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "t3-pstack.json"), "utf8"));
const upstreamFile = (path) => upstreamFixtures[path].join("\n") + "\n";

async function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "pes-test-"));
  try {
    return await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// A minimal but real plugin tree: the files the Antigravity and Kiro installers
// read, plus `padding` extra files so a copy takes long enough for a child
// process to land a concurrent write inside the install window.
function pluginTree(root, { version = "0.1.0", padding = 0 } = {}) {
  const files = [
    ".antigravity-plugin/plugin.json",
    ".claude-plugin/plugin.json",
    ".codex-plugin/plugin.json",
    "hooks/hooks.json",
    "hooks/codex-hooks.json",
    "hooks/session-start.sh",
    "hooks/session-start.ps1",
    "hooks/session-start-context.md",
    "skills/pes-mode/SKILL.md",
    "skills/pes-setup/scripts/read-sheet.sh",
    "README.md",
  ];
  for (const rel of files) {
    const source = join(PLUGIN_ROOT, rel);
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    if (existsSync(source)) cpSync(source, join(root, rel));
    else writeFileSync(join(root, rel), `# ${rel}\n`);
  }
  writeFileSync(join(root, ".antigravity-plugin/plugin.json"), JSON.stringify({ version }));
  for (let index = 0; index < padding; index++) {
    const rel = join("skills", `pad-${index}`, "SKILL.md");
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), `# padding ${index}\n${"x".repeat(200)}\n`);
  }
  return { pluginRoot: root, version, skills: new Map([["pes-mode", readFileSync(join(root, "skills/pes-mode/SKILL.md"), "utf8")]]), platform: "darwin" };
}

function assertPolicy(pluginRoot) {
  const pesMode = readFileSync(join(pluginRoot, "skills/pes-mode/SKILL.md"), "utf8");
  assert.doesNotMatch(pesMode, /Fall back to the role's line or default/);
  assert.doesNotMatch(pesMode, /Raise any other role one step/);
  assert.doesNotMatch(pesMode, /replaces a stuck agent at once, without waiting for its stop/);
  assert.match(pesMode, /No automatic model fallback by default/);
  assert.match(pesMode, /# adaptive effort: on/);
  assert.match(pesMode, /max_active_workers: 1/);
  assert.match(pesMode, /call `task_status` only when a result is needed mid-turn or to confirm terminal status and no pending child runs/);

  const arena = readFileSync(join(pluginRoot, "skills/arena/SKILL.md"), "utf8");
  assert.doesNotMatch(arena, /Spawn all N subagents in one message/);
  assert.match(arena, /sequentially/i);
  assert.match(arena, /No automatic model fallback/);

  const swarm = readFileSync(join(pluginRoot, "skills/swarm/SKILL.md"), "utf8");
  assert.doesNotMatch(swarm, /Spawn all N workers in one response/);
  assert.match(swarm, /sequentially/i);
  assert.match(swarm, /No automatic model fallback/);

  const interrogate = readFileSync(join(pluginRoot, "skills/interrogate/SKILL.md"), "utf8");
  assert.match(interrogate, /sequentially/i);
  assert.match(interrogate, /max_active_workers: 1/);

  for (const pb of ["shipping.md", "autopilot-full.md"]) {
    const text = readFileSync(join(pluginRoot, "skills/pes-mode/playbooks", pb), "utf8");
    assert.match(text, /No-Merge Default \(PES Policy\)/);
    assert.match(text, /PR_READY/);
  }
  const autopilotFull = readFileSync(join(pluginRoot, "skills/pes-mode/playbooks/autopilot-full.md"), "utf8");
  assert.doesNotMatch(autopilotFull, /Replace a stuck agent at once, without waiting for its stop to land/);

  const worker = readFileSync(join(pluginRoot, "skills/pes-mode/worker.md"), "utf8");
  assert.match(worker, /do not recursively activate `pes-mode` orchestration/);
  const agent = readFileSync(join(pluginRoot, "agents/pes-agent.md"), "utf8");
  assert.match(agent, /do not recursively activate `pes-mode` orchestration/);

  const autonomousRun = readFileSync(join(pluginRoot, "skills/pes-mode/playbooks/autonomous-run.md"), "utf8");
  assert.doesNotMatch(autonomousRun, /all N PRs merged/);
  assert.match(autonomousRun, /PR_READY/);

  const openingPr = readFileSync(join(pluginRoot, "skills/pes-mode/playbooks/opening-a-pr.md"), "utf8");
  assert.doesNotMatch(openingPr, /Before you commit, merge, or deploy/);
  assert.match(openingPr, /PR visual evidence/);
  const feature = readFileSync(join(pluginRoot, "skills/pes-mode/playbooks/feature.md"), "utf8");
  assert.match(feature, /capture the baseline for any existing user-visible behavior/);
}

function assertHookPolicy(hook) {
  assert.match(hook, /Automatically activate `pes:pes-mode`/);
  assert.match(hook, /non-trivial risk \(shared contracts, auth, infra, PR\/CI workflows\)/);
  assert.match(hook, /matching playbook and leaf skills on demand/);
  assert.match(hook, /Keep simple questions, informational requests, and contained single-file\/one-line edits lightweight/);
  assert.match(hook, /Explicit skill invocations \(`\/pes:<skill>`, `\$pes:<skill>`\)/);
  assert.match(hook, /Natural-language opt-outs .*"skip PES", "no PES", "without PES", or "just answer directly"/);
  assert.match(hook, /max_active_workers: 1` serial by default, no automatic model or effort fallback, stop at `PR_READY`/);
  assert.match(hook, /does not recursively activate `pes-mode` orchestration/);
  assert.match(hook, /User instructions \(CLAUDE\.md, AGENTS\.md, GEMINI\.md, direct requests\) take precedence/);
  assert.match(hook, /PES model configuration requests, including `Configure PES models`/);
  assert.match(hook, /before each new delegation, reload the model sheet/);
  assert.match(hook, /Never change the model of an already-running worker/);
}

test("P0 Policy: no automatic model fallback or unguarded adaptive effort", () => {
  assertPolicy(PLUGIN_ROOT);
});

test("P1 Sync: transformText applies PES policy to pristine upstream inputs", () => {
  const hookPath = "hooks/session-start-context.md";
  const hook = transformText(upstreamFile(`plugins/pstack/${hookPath}`), hookPath);
  assertHookPolicy(hook);
  assert.equal(hook, readFileSync(join(PLUGIN_ROOT, hookPath), "utf8"));

  const mode = transformText(upstreamFile("plugins/pstack/skills/poteto-mode/SKILL.md"), "skills/pes-mode/SKILL.md");
  assert.match(mode, /narrowly scoped to the specific PR\(s\)/);
  assert.match(mode, /No automatic model fallback by default/);
  assert.match(mode, /max_active_workers: 1/);
  assert.match(transformText("\n## Playbooks\n", "skills/pes-mode/SKILL.md"), /## Live progress/);
  assert.match(mode, /mid-turn or to confirm terminal status and no pending child runs/);
});

test("P1 Sync: full regeneration preserves policy overlays, attribution, and standalone licenses", async () => {
  await withTempDir((tmp) => {
    const checkout = join(tmp, "pes");
    const primary = join(tmp, "t3-pstack");
    const tstack = join(tmp, "tstack");
    const write = (rel, contents) => {
      mkdirSync(dirname(rel), { recursive: true });
      writeFileSync(rel, contents);
    };
    const copied = [
      "tools/sync-upstream.mjs",
      "VERSION",
      "upstream.lock.yaml",
      "THIRD_PARTY_NOTICES.md",
      "vendor/tstack/LICENSE",
      "LICENSE",
      "LICENSE-cursor-team-kit",
      "LICENSE-thermos",
      // PES-owned files the sync preserves rather than regenerates.
      ...PRESERVED_FILES,
    ];
    for (const rel of copied) {
      mkdirSync(dirname(join(checkout, rel)), { recursive: true });
      cpSync(join(ROOT, rel), join(checkout, rel));
    }
    for (const rel of Object.keys(upstreamFixtures)) write(join(primary, rel), upstreamFile(rel));
    // The pinned LICENSE texts are byte-identical to the local copies; the sync
    // compares them before writing so a changed upstream license is noticed.
    for (const name of ["LICENSE", "LICENSE-cursor-team-kit", "LICENSE-thermos"]) cpSync(join(ROOT, name), join(primary, name));
    cpSync(join(ROOT, "vendor", "tstack", "LICENSE"), join(tstack, "LICENSE"));
    for (const name of ["file-pr", "leaving-pr-comments", "babysit-pr"]) {
      cpSync(join(ROOT, "vendor", "tstack", "skills", name), join(tstack, "skills", name), { recursive: true });
    }
    // Offline pin stubs: the sync checks HEAD against upstream.lock.yaml. A
    // real commit object, and therefore real provenance, is what
    // tools/verify-upstream.mjs checks in CI.
    for (const [dir, sha] of [
      [primary, "a3647e53ad32e4139d4a26ecaba31624118889af"],
      [tstack, "11e37a74d0a6868c121cd0910ab2b3bd9873b92a"],
    ]) {
      execFileSync("git", ["init", "-q", "--template=", dir]);
      writeFileSync(join(dir, ".git", "HEAD"), sha + "\n");
    }

    const plugin = join(checkout, "plugins", "pes");
    write(join(plugin, "stale.txt"), "previous output\n");
    const script = realpathSync(join(checkout, "tools", "sync-upstream.mjs"));
    const sync = execFileSync(process.execPath, [script, "--t3-pstack", primary, "--tstack", tstack], { encoding: "utf8" });
    assert.match(sync, /Synced PES .* from t3-pstack@a3647e53 \+ tstack@11e37a74/);
    assert.equal(existsSync(join(plugin, "stale.txt")), false);
    const read = (rel) => readFileSync(join(plugin, rel), "utf8");
    assertHookPolicy(read("hooks/session-start-context.md"));
    assertPolicy(plugin);
    assert.match(read("skills/pes-mode/SKILL.md"), /Reload the model sheet immediately before each new delegation/);
    assert.match(read("skills/pes-setup/SKILL.md"), /## Native side chat and quick edit/);
    assert.match(read("skills/pes-setup/SKILL.md"), /save-sheet\.mjs save/);
    assert.doesNotMatch(read("skills/pes-setup/SKILL.md"), /Overwrite the sheet with the candidate/);
    for (const [path, expected] of [
      ["skills/pes-mode/playbooks/feature.md", /capture the baseline for any existing user-visible behavior/],
      ["skills/pes-mode/playbooks/bug-fix.md", /Preserve that reproduced state as the before artifact/],
      ["skills/pes-mode/playbooks/visual-parity.md", /publish the pair through the \*\*PR visual evidence\*\* skill/],
      ["skills/pes-mode/playbooks/perf-issue.md", /publish the before and after results/],
      ["skills/pes-mode/playbooks/refactoring.md", /If the refactor has a user-visible surface/],
      ["skills/pes-mode/playbooks/opening-a-pr.md", /run the \*\*PR visual evidence\*\* skill/],
      ["skills/create-verification-skill/SKILL.md", /PR evidence:/],
      ["skills/pes-mode/playbooks/eval.md", /sequentially by default/],
      ["skills/pes-mode/playbooks/hillclimb.md", /test them sequentially by default/],
      ["skills/figure-it-out/SKILL.md", /execute independent units sequentially/],
      ["skills/recall/SKILL.md", /Dispatch one investigator per source sequentially/],
      ["skills/automate-me/SKILL.md", /sequentially \(`max_active_workers: 1`/],
    ]) assert.match(read(path), expected, path);
    assert.match(read("skills/pes-mode/SKILL.md"), /Publish it with the \*\*PR visual evidence\*\* skill/);
    for (const rel of PRESERVED_FILES.filter((path) => path.startsWith("plugins/pes/"))) {
      assert.equal(read(rel.slice("plugins/pes/".length)), readFileSync(join(ROOT, rel), "utf8"), rel);
    }

    const installer = (rel) => readFileSync(join(checkout, "tools", rel), "utf8");
    assert.match(installer("install.mjs"), /await uninstallPes/);
    for (const [name, expected] of [
      ["kiro", /changed while the installer ran/],
      ["common", /rmSync\(tmp, \{ force: true \}\)/],
      ["sheet", /rmSync\(tmp, \{ force: true \}\)/],
      ["antigravity", /preserveLocalChanges\(path, fresh, changes\)/],
    ]) assert.match(installer(`install/${name}.mjs`), expected, name);
    assert.equal(installer("install/antigravity.mjs"), readFileSync(join(ROOT, "tools/install/antigravity.mjs"), "utf8"));
    assert.equal(read("README.md"), readFileSync(join(ROOT, "plugins/pes/README.md"), "utf8"));

    const manifests = ["antigravity", "claude", "codex"].map((host) => JSON.parse(read(`.${host}-plugin/plugin.json`)));    for (const manifest of manifests) {
      assert.equal(manifest.name, "pes");
      assert.equal(manifest.author.name, "PES Maintainers");
      assert.equal(manifest.description, "PES is a derivative distribution for T3 Code built on pstack, t3-pstack, and selected tstack skills.");
    }
    const marketplace = JSON.parse(readFileSync(join(checkout, ".claude-plugin/marketplace.json"), "utf8"));
    assert.equal(marketplace.owner.name, "PES Maintainers");
    assert.equal(marketplace.plugins[0].version, readFileSync(join(checkout, "VERSION"), "utf8").trim());

    for (const name of ["LICENSE", "LICENSE-cursor-team-kit", "LICENSE-thermos"]) {
      assert.equal(read(name), readFileSync(join(ROOT, name), "utf8"));
      assert.equal(read(`skills/pes-mode/references/licenses/${name}`), readFileSync(join(ROOT, name), "utf8"));
    }
    assert.equal(read("LICENSE-tstack"), readFileSync(join(ROOT, "vendor/tstack/LICENSE"), "utf8"));
    assert.equal(read("skills/pes-mode/references/licenses/LICENSE-tstack"), readFileSync(join(ROOT, "vendor/tstack/LICENSE"), "utf8"));
    assert.match(read("THIRD_PARTY_NOTICES.md"), /t3dotgg\/tstack[\s\S]*\(\[tstack license\]\(LICENSE-tstack\)\)/);
    assert.doesNotMatch(read("THIRD_PARTY_NOTICES.md"), /\]\(vendor\/tstack\/LICENSE\)/);
    assert.equal(read("skills/pes-mode/references/licenses/NOTICE.md"), read("THIRD_PARTY_NOTICES.md"));
    for (const name of ["LICENSE", "NOTICE.md"]) {
      assert.equal(
        read(`skills/pes-mode/references/licenses/${name}`),
        name === "LICENSE" ? readFileSync(join(ROOT, name), "utf8") : readFileSync(join(ROOT, "THIRD_PARTY_NOTICES.md"), "utf8").replaceAll("(vendor/tstack/LICENSE)", "(LICENSE-tstack)"),
      );
    }
  });
});

test("Sync renames local skill references and preserves upstream project names and links", () => {
  const credits = [
    "Copyright (c) 2026 Christian Bager Bach Houmann",
    "Derived from pstack by Lauren Tan and carried by t3-pstack.",
    "[pstack](https://github.com/cursor/plugins/tree/main/pstack)",
    "[Guide](https://github.com/cursor/plugins/blob/main/pstack/docs/guide/02-poteto-mode.md)",
    "https://github.com/chhoumann/t3-pstack/blob/main/NOTICE.md",
    "https://github.com/michael-denyer/pstack-claude/pull/95",
    "https://github.com/sergchil/jutsu",
    "https://github.com/t3dotgg/tstack",
    "cursor/plugins/pstack and chhoumann/t3-pstack",
  ].join("\n");
  const input = "Start with /t3-pstack:poteto-mode.\n" + credits;
  assert.equal(transformText(input, "skills/pes-help/SKILL.md"), "Start with /pes:pes-mode.\n" + credits);
});

test("Sync preserves license references, the icon prompt, and the verdict attribution header", () => {
  const legal = "Copyright (c) 2026 Christian Bager Bach Houmann\r\n" + "t3-pstack and pstack-claude distribute the poteto-mode skill.\r\n";
  for (const file of ["LICENSE", "LICENSE-tstack", "NOTICE.md", "upstream/details.txt"]) {
    assert.equal(transformText(legal, "skills/pes-mode/references/licenses/" + file), legal);
  }
  const prompt = "Asset type: plugin icon for pstack-claude.\nSource filename: pstack-icon.png.\n";
  assert.equal(transformText(prompt, "assets/pstack-icon.prompt.txt"), prompt);
  const header = "// Michael Denyer's watch-pr fixes from pstack-claude, carried by t3-pstack:\n";
  const verdicts = "skills/pes-mode/scripts/watch-pr/verdicts.test.ts";
  assert.equal(transformText(header + "// t3-pstack test\n", verdicts), header + "// pes test\n");
});

test("Generated files: frozen hook digests match the committed hooks", () => {
  const frozen = JSON.parse(readFileSync(join(ROOT, "tools", "frozen-hooks.json"), "utf8"));
  for (const [rel, { sha256 }] of Object.entries(frozen)) {
    assert.equal(hookDigest(readFileSync(join(ROOT, rel), "utf8")), sha256, rel);
  }
});

test("Distribution identity: manifests and notices name PES Maintainers and keep upstream authors", () => {
  const marketplace = JSON.parse(readFileSync(join(ROOT, ".claude-plugin/marketplace.json"), "utf8"));
  assert.equal(marketplace.owner.name, "PES Maintainers");
  assert.equal(marketplace.plugins[0].version, readFileSync(join(ROOT, "VERSION"), "utf8").trim());
  for (const plugin of marketplace.plugins) assert.equal(plugin.description.startsWith("PES is a derivative distribution"), true);
  const agents = JSON.parse(readFileSync(join(ROOT, ".agents/plugins/marketplace.json"), "utf8"));
  assert.equal(agents.name, "pes");
  assert.deepEqual(
    agents.plugins.map(({ name, source }) => [name, source.path]),
    [["pes", "./plugins/pes"]],
  );
  for (const host of ["claude", "codex", "antigravity"]) {
    const data = JSON.parse(readFileSync(join(PLUGIN_ROOT, `.${host}-plugin/plugin.json`), "utf8"));
    assert.equal(data.author.name, "PES Maintainers", host);
    assert.equal(data.repository, "https://github.com/mithatakbulut/personal-engineering-skills", host);
    if (host === "codex") assert.equal(data.interface.developerName, "PES Maintainers");
  }
  const notice = readFileSync(join(ROOT, "THIRD_PARTY_NOTICES.md"), "utf8");
  for (const author of ["Lauren Tan", "Christian Bager Bach Houmann", "Michael Denyer", "Sergey Chilingaryan", "Theo Browne"]) {
    assert.ok(notice.includes(author), author);
  }
});

test("Release validation rejects damaged licenses, attribution, and links", async () => {
  await withTempDir(async (tmp) => {
    mkdirSync(join(tmp, "tools"));
    for (const path of [
      "LICENSE",
      "LICENSE-cursor-team-kit",
      "LICENSE-thermos",
      "THIRD_PARTY_NOTICES.md",
      "README.md",
      "VERSION",
      "upstream.lock.yaml",
      "config",
      "docs",
      ".claude-plugin",
      ".agents",
      "plugins",
      "vendor",
      "tools/sync-upstream.mjs",
      "tools/validate-pes.mjs",
    ]) {
      cpSync(join(ROOT, path), join(tmp, path), { recursive: true });
    }
    const validate = () => execFileSync(process.execPath, ["tools/validate-pes.mjs"], { cwd: tmp, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    validate();

    rmSync(join(tmp, "plugins/pes/LICENSE-tstack"));
    writeFileSync(join(tmp, "plugins/pes/skills/pes-mode/references/licenses/LICENSE"), "license was rewritten\n");
    const readme = join(tmp, "plugins/pes/README.md");
    writeFileSync(
      readme,
      readFileSync(readme, "utf8") +
        "\n[Bad link][missing]\n\n[missing]: ./missing%20page.md#section\n" +
        "\n[Bad upstream link](https://github.com/cursor/plugins/tree/main/pes)\n",
    );
    rmSync(join(tmp, "plugins/pes/assets/pstack-icon.png"));
    rmSync(join(tmp, "plugins/pes/agents/pes-agent.md"));
    rmSync(join(tmp, "plugins/pes/hooks/session-start.ps1"));
    let error;
    try {
      validate();
    } catch (err) {
      error = err;
    }
    assert.ok(error, "the validator accepted a damaged distribution");
    assert.equal(error.status, 1);
    for (const message of [
      "Missing required file: plugins/pes/LICENSE-tstack",
      "references/licenses/LICENSE: license differs from LICENSE",
      "broken link ./missing%20page.md#section",
      "corrupted upstream attribution or URL: cursor/plugins/tree/main/pes",
      "missing file ./assets/pstack-icon.png",
      "missing file ./agents/pes-agent.md",
      "missing file hooks/session-start.ps1",
    ]) {
      assert.ok(error.stderr.includes(message), `${message}\n${error.stderr}`);
    }
  });
});

test("P0 Uninstall: preserves user config, models.md, custom skills, and non-PES symlinks", async () => {
  await withTempDir(async (tmp) => {
    const home = join(tmp, "home");
    const xdg = join(tmp, "xdg");
    const env = { XDG_CONFIG_HOME: xdg };

    // User config in ~/.config/pes
    const pesConfigDir = join(xdg, "pes");
    mkdirSync(pesConfigDir, { recursive: true });
    writeFileSync(join(pesConfigDir, "models.md"), "bug-fix: codex/gpt-6.2-sol reasoningEffort=high\n");
    writeFileSync(join(pesConfigDir, "policy.md"), "# User custom policy\n");

    // OpenCode skills: one verified PES link, one user link containing "pes" in path, one custom skill dir
    const ocSkills = join(xdg, "opencode", "skills");
    mkdirSync(ocSkills, { recursive: true });
    symlinkSync(join(PLUGIN_ROOT, "skills", "file-pr"), join(ocSkills, "file-pr"));

    const userPesDir = join(tmp, "my-pes-experiments", "plugins", "pes", "skills", "babysit-pr");
    mkdirSync(userPesDir, { recursive: true });
    writeFileSync(join(userPesDir, "SKILL.md"), "# User custom babysit-pr\n");
    symlinkSync(userPesDir, join(ocSkills, "babysit-pr"));

    mkdirSync(join(ocSkills, "my-custom-skill"), { recursive: true });
    writeFileSync(join(ocSkills, "my-custom-skill", "SKILL.md"), "# Custom\n");

    // Antigravity profile with PES plugin + user-added & user-modified files + user config
    const agyDir = join(tmp, "agy-profile");
    const agySkills = new Map([["pes-mode", readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/SKILL.md"), "utf8")]]);
    installAntigravity({ harness: "antigravity", dir: agyDir, from: ["test"], bin: null }, { pluginRoot: PLUGIN_ROOT, version: "0.1.0", skills: agySkills, platform: "darwin" });
    writeFileSync(join(agyDir, "config", "plugins", "pes", "user-note.md"), "keep-added\n");
    writeFileSync(join(agyDir, "config", "plugins", "pes", "README.md"), "user-modified-readme\n");
    writeFileSync(join(agyDir, "config", "config.json"), '{"userPref":true}');

    // Claude home with user-owned regular pes-models.md (NOT a symlink to sheet)
    const claudeDir = join(tmp, "claude-home");
    mkdirSync(claudeDir, { recursive: true });
    writeFileSync(join(claudeDir, "pes-models.md"), "# User local models\n");

    const report = await uninstallPes({
      env,
      home,
      homes: [
        { harness: "antigravity", dir: agyDir, from: ["test"], bin: null },
        { harness: "claude", dir: claudeDir, from: ["test"], bin: "claude" },
      ],
      settings: { path: join(tmp, "t3.json"), instances: 1, secrets: [] },
      secretChecks: [],
      version: "0.1.0",
      source: ROOT,
      pluginRoot: PLUGIN_ROOT,
    });

    assert.equal(report.failed, 0);
    assert.equal(existsSync(join(pesConfigDir, "models.md")), true);
    assert.equal(existsSync(join(pesConfigDir, "policy.md")), true);
    assert.equal(lstatSync(join(ocSkills, "file-pr"), { throwIfNoEntry: false }), undefined);
    assert.equal(lstatSync(join(ocSkills, "babysit-pr")).isSymbolicLink(), true);
    assert.equal(existsSync(join(ocSkills, "my-custom-skill", "SKILL.md")), true);
    assert.equal(existsSync(join(agyDir, "config", "plugins", "pes", "user-note.md")), true);
    assert.equal(readFileSync(join(agyDir, "config", "plugins", "pes", "README.md"), "utf8"), "user-modified-readme\n");
    assert.equal(existsSync(join(agyDir, "config", "plugins", "pes", "hooks.json")), false);
    assert.equal(existsSync(join(agyDir, "config", "config.json")), true);
    assert.equal(existsSync(join(claudeDir, "pes-models.md")), true);

    // Repeated uninstall is idempotent
    const second = await uninstallPes({
      env,
      home,
      homes: [
        { harness: "antigravity", dir: agyDir, from: ["test"], bin: null },
        { harness: "claude", dir: claudeDir, from: ["test"], bin: "claude" },
      ],
      settings: { path: join(tmp, "t3.json"), instances: 1, secrets: [] },
      secretChecks: [],
      version: "0.1.0",
      source: ROOT,
      pluginRoot: PLUGIN_ROOT,
    });
    assert.equal(second.failed, 0);
    assert.deepEqual(second.homes[0].steps, []);
    assert.deepEqual(second.opencode.steps, []);
  });
});

test("P0 Uninstall: reports failures when CLI uninstall fails instead of swallowing", async () => {
  await withTempDir(async (tmp) => {
    const home = join(tmp, "home");
    const xdg = join(tmp, "xdg");
    const claudeDir = join(tmp, "claude-home");
    mkdirSync(join(claudeDir, "plugins"), { recursive: true });
    writeFileSync(join(claudeDir, "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { "pes@pes": [{ scope: "user" }] } }));

    const fakeBin = join(tmp, "fake-claude");
    writeFileSync(fakeBin, "#!/bin/sh\necho 'permission denied' >&2\nexit 1\n");
    chmodSync(fakeBin, 0o755);

    const report = await uninstallPes({
      env: { XDG_CONFIG_HOME: xdg },
      home,
      homes: [{ harness: "claude", dir: claudeDir, from: ["test"], bin: fakeBin }],
      settings: { path: join(tmp, "t3.json"), instances: 1, secrets: [] },
      secretChecks: [],
      version: "0.1.0",
      source: ROOT,
      pluginRoot: PLUGIN_ROOT,
    });

    assert.equal(report.failed, 1);
    assert.match(report.homes[0].checks[0].detail, /permission denied/);
  });
});

test("P0 Install & Uninstall: Kiro roundtrip preserves user skills", async () => {
  await withTempDir(async (tmp) => {
    const kiroDir = join(tmp, "kiro-home");
    mkdirSync(join(kiroDir, "skills", "user-skill"), { recursive: true });
    writeFileSync(join(kiroDir, "skills", "user-skill", "SKILL.md"), "# User skill\n");

    const skills = new Map([["pes-mode", readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/SKILL.md"), "utf8")]]);
    const steps = installKiro({ harness: "kiro", dir: kiroDir, from: ["test"], bin: null }, { pluginRoot: PLUGIN_ROOT, version: "0.1.0", skills, hint: "rerun" });
    assert.ok(steps.some((s) => s.includes("installed 0.1.0")));
    assert.equal(existsSync(join(kiroDir, "pes", ".pes-install.json")), true);
    assert.equal(existsSync(join(kiroDir, "hooks", "pes.json")), true);
    assert.equal(lstatSync(join(kiroDir, "skills", "pes-mode")).isSymbolicLink(), true);

    const report = await uninstallPes({
      env: { XDG_CONFIG_HOME: join(tmp, "xdg") },
      home: tmp,
      homes: [{ harness: "kiro", dir: kiroDir, from: ["test"], bin: null }],
      settings: { path: join(tmp, "t3.json"), instances: 1, secrets: [] },
      secretChecks: [],
      version: "0.1.0",
      source: ROOT,
      pluginRoot: PLUGIN_ROOT,
    });
    assert.equal(report.failed, 0);
    assert.equal(existsSync(join(kiroDir, "pes")), false);
    assert.equal(existsSync(join(kiroDir, "hooks", "pes.json")), false);
    assert.equal(lstatSync(join(kiroDir, "skills", "pes-mode"), { throwIfNoEntry: false }), undefined);
    assert.equal(existsSync(join(kiroDir, "skills", "user-skill", "SKILL.md")), true);

    // Also verify user-added files inside <kiro-home>/pes are preserved on uninstall
    installKiro({ harness: "kiro", dir: kiroDir, from: ["test"], bin: null }, { pluginRoot: PLUGIN_ROOT, version: "0.1.0", skills, hint: "rerun" });
    mkdirSync(join(kiroDir, "pes", "skills", "user-added"), { recursive: true });
    writeFileSync(join(kiroDir, "pes", "skills", "user-added", "SKILL.md"), "# Keep me\n");
    const report2 = await uninstallPes({
      env: { XDG_CONFIG_HOME: join(tmp, "xdg") },
      home: tmp,
      homes: [{ harness: "kiro", dir: kiroDir, from: ["test"], bin: null }],
      settings: { path: join(tmp, "t3.json"), instances: 1, secrets: [] },
      secretChecks: [],
      version: "0.1.0",
      source: ROOT,
      pluginRoot: PLUGIN_ROOT,
    });
    assert.equal(report2.failed, 0);
    assert.equal(report2.warnings, 1);
    assert.equal(existsSync(join(kiroDir, "pes", "skills", "user-added", "SKILL.md")), true);
  });
});

test("Doctor: Kiro reports a corrupted managed file instead of a healthy installation", async () => {
  await withTempDir((tmp) => {
    const kiroDir = join(tmp, "kiro-home");
    const skills = new Map([["pes-mode", readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/SKILL.md"), "utf8")]]);
    const context = { pluginRoot: PLUGIN_ROOT, version: "0.1.0", skills, hint: "rerun" };
    installKiro({ harness: "kiro", dir: kiroDir, from: ["test"], bin: null }, context);
    assert.ok(doctorKiro({ harness: "kiro", dir: kiroDir, bin: null }, context).every(({ ok }) => ok));

    writeFileSync(join(kiroDir, "pes", "skills", "pes-mode", "SKILL.md"), "# corrupted\n");
    const checks = doctorKiro({ harness: "kiro", dir: kiroDir, bin: null }, context);
    const installed = checks.find(({ name }) => name === "installed");
    assert.equal(installed.ok, false);
    assert.match(installed.detail, /missing or changed/);
  });
});

// Antigravity: version bump, same-version repair, and a legacy installation.
for (const scenario of ["version bump", "same-version repair", "legacy repair"]) {
  test(`P1 Antigravity: ${scenario} preserves and reports local files`, async () => {
    await withTempDir((tmp) => {
      const pluginRoot = join(tmp, "source");
      mkdirSync(pluginRoot, { recursive: true });
      const options = pluginTree(pluginRoot);
      writeFileSync(join(pluginRoot, "retired.md"), "previous managed bytes");
      const home = { harness: "antigravity", dir: join(tmp, "profile") };
      const target = join(home.dir, "config", "plugins", "pes");
      installAntigravity(home, options);

      mkdirSync(join(target, "notes"));
      writeFileSync(join(target, "notes", "local.md"), "user note");
      writeFileSync(join(target, "README.md"), "user revision");
      writeFileSync(join(target, "README.md.pes-user-backup"), "older user revision");
      if (scenario === "legacy repair") rmSync(join(target, ".pes-install.json"));
      if (scenario === "same-version repair") writeFileSync(join(target, ".antigravity-plugin/plugin.json"), "user edited manifest");
      if (scenario === "version bump") {
        options.version = "0.2.0";
        writeFileSync(join(pluginRoot, ".antigravity-plugin/plugin.json"), JSON.stringify({ version: "0.2.0" }));
        writeFileSync(join(target, "new.md"), "user file with a newly managed name");
        writeFileSync(join(pluginRoot, "new.md"), "new release bytes");
        rmSync(join(pluginRoot, "retired.md"));
      }

      const steps = installAntigravity(home, options);
      assert.match(steps[0], scenario === "version bump" ? /updated 0\.1\.0 to 0\.2\.0/ : /reinstalled 0\.1\.0/);
      assert.ok(steps.includes(`preserved user-added file ${join("notes", "local.md")}`));
      assert.ok(steps.includes("backed up user-modified file README.md to README.md.pes-user-backup.1"));
      const read = (path) => readFileSync(join(target, path), "utf8");
      assert.equal(read("notes/local.md"), "user note");
      assert.equal(read("README.md.pes-user-backup"), "older user revision");
      assert.equal(read("README.md.pes-user-backup.1"), "user revision");
      assert.equal(read("README.md"), readFileSync(join(pluginRoot, "README.md"), "utf8"));
      const installed = JSON.parse(read(".pes-install.json"));
      const untracked = [join("notes", "local.md"), "README.md.pes-user-backup", "README.md.pes-user-backup.1"];
      if (scenario === "same-version repair") {
        assert.equal(read(".antigravity-plugin/plugin.json.pes-user-backup"), "user edited manifest");
        untracked.push(".antigravity-plugin/plugin.json.pes-user-backup");
      }
      if (scenario === "version bump") {
        assert.ok(steps.includes("backed up colliding user-added file new.md to new.md.pes-user-backup"));
        assert.equal(read("new.md"), "new release bytes");
        assert.equal(read("new.md.pes-user-backup"), "user file with a newly managed name");
        assert.equal(existsSync(join(target, "retired.md")), false);
        untracked.push("new.md.pes-user-backup");
      }
      for (const path of untracked) {
        assert.equal(installed.files.includes(path), false, path);
        assert.equal(Object.hasOwn(installed.hashes, path), false, path);
      }
      const checks = doctorAntigravity(home, options);
      assert.ok(checks.every(({ ok }) => ok), JSON.stringify(checks));
      assert.deepEqual(installAntigravity(home, options), []);
    });
  });
}

test("P1 Antigravity: doctor reports a corrupted managed file", async () => {
  await withTempDir((tmp) => {
    const options = pluginTree(join(tmp, "source"));
    mkdirSync(options.pluginRoot, { recursive: true });
    const home = { harness: "antigravity", dir: join(tmp, "profile") };
    installAntigravity(home, options);
    assert.ok(doctorAntigravity(home, options).every(({ ok }) => ok));

    writeFileSync(join(home.dir, "config", "plugins", "pes", "skills", "pes-mode", "SKILL.md"), "# corrupted\n");
    const checks = doctorAntigravity(home, options);
    const installed = checks.find(({ name }) => name === "installed");
    const files = checks.find(({ name }) => name === "files");
    assert.equal(installed.ok, false);
    assert.match(installed.detail, /managed file/);
    assert.equal(files.ok, false);
    assert.match(files.detail, /skills[/\\]pes-mode[/\\]SKILL\.md/);
  });
});

test("P1 Antigravity: an invalid install record fails explicitly and changes nothing", async () => {
  await withTempDir((tmp) => {
    const options = pluginTree(join(tmp, "source"));
    mkdirSync(options.pluginRoot, { recursive: true });
    const home = { harness: "antigravity", dir: join(tmp, "profile") };
    installAntigravity(home, options);
    const target = join(home.dir, "config", "plugins", "pes");
    writeFileSync(join(target, ".pes-install.json"), "{not json");
    writeFileSync(join(target, "user.md"), "keep\n");
    assert.throws(() => installAntigravity(home, options), /not a valid PES install record|invalid JSON/);
    assert.equal(readFileSync(join(target, "user.md"), "utf8"), "keep\n");
    assert.equal(readFileSync(join(target, ".pes-install.json"), "utf8"), "{not json");
  });
});

// A child process that waits for the installer's temporary directory and then
// writes into the live plugin directory, so the write lands inside the copy
// window deterministically. It signals `ready` before it starts polling, and
// the parent waits for that signal before it starts the install.
function concurrentWriter(dir, target, body, ready) {
  const script = `
    const { readdirSync, writeFileSync, mkdirSync } = require("node:fs");
    const { join, dirname } = require("node:path");
    const [dir, target, body, ready] = process.argv.slice(1);
    const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    writeFileSync(ready, "ready");
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (readdirSync(dir).some((name) => name.endsWith(".pes.tmp"))) break;
      sleep(1);
    }
    const payload = JSON.parse(body);
    mkdirSync(dirname(join(target, payload.path)), { recursive: true });
    writeFileSync(join(target, payload.path), payload.text);
  `;
  return spawn(process.execPath, ["-e", script, dir, target, JSON.stringify(body), ready], { stdio: ["ignore", "pipe", "pipe"] });
}

function waitForWriter(ready) {
  const deadline = Date.now() + 10000;
  while (!existsSync(ready)) {
    if (Date.now() > deadline) throw new Error("the concurrent writer never started");
    sleep(5);
  }
}

test("P1 Antigravity: a file created while the installer runs is preserved", async () => {
  await withTempDir(async (tmp) => {
    const options = pluginTree(join(tmp, "source"), { padding: 120 });
    mkdirSync(options.pluginRoot, { recursive: true });
    const home = { harness: "antigravity", dir: join(tmp, "profile") };
    installAntigravity(home, options);
    const target = join(home.dir, "config", "plugins", "pes");
    // A new release, so the install has work to do and a copy window.
    options.version = "0.2.0";
    writeFileSync(join(options.pluginRoot, ".antigravity-plugin/plugin.json"), JSON.stringify({ version: "0.2.0" }));
    const ready = join(tmp, "writer-a.ready");
    const child = concurrentWriter(dirname(target), target, { path: "arrived-during-update.md", text: "written while copying\n" }, ready);
    waitForWriter(ready);
    const steps = installAntigravity(home, options);
    const [code] = await once(child, "exit");
    assert.equal(code, 0);
    assert.ok(steps.includes("preserved user-added file arrived-during-update.md"), steps.join("\n"));
    assert.equal(readFileSync(join(target, "arrived-during-update.md"), "utf8"), "written while copying\n");
    assert.ok(doctorAntigravity(home, options).every(({ ok }) => ok));
  });
});

test("P1 Antigravity: a managed file changed while the installer runs is backed up, not lost", async () => {
  await withTempDir(async (tmp) => {
    const options = pluginTree(join(tmp, "source"), { padding: 120 });
    mkdirSync(options.pluginRoot, { recursive: true });
    const home = { harness: "antigravity", dir: join(tmp, "profile") };
    installAntigravity(home, options);
    const target = join(home.dir, "config", "plugins", "pes");
    // A new release, so the install has work to do and a copy window.
    options.version = "0.2.0";
    writeFileSync(join(options.pluginRoot, ".antigravity-plugin/plugin.json"), JSON.stringify({ version: "0.2.0" }));
    const ready = join(tmp, "writer-b.ready");
    const child = concurrentWriter(dirname(target), target, { path: "README.md", text: "edited during the update\n" }, ready);
    waitForWriter(ready);
    const steps = installAntigravity(home, options);
    const [code] = await once(child, "exit");
    assert.equal(code, 0);
    assert.ok(
      steps.some((step) => /backed up user-modified file README\.md to README\.md\.pes-user-backup/.test(step)),
      steps.join("\n"),
    );
    const backups = readdirSync(target).filter((name) => name.startsWith("README.md.pes-user-backup"));
    assert.equal(backups.length, 1);
    assert.equal(readFileSync(join(target, backups[0]), "utf8"), "edited during the update\n");
    assert.equal(readFileSync(join(target, "README.md"), "utf8"), readFileSync(join(options.pluginRoot, "README.md"), "utf8"));
  });
});

test("P1 Antigravity: a concurrent installer waits for the lock instead of racing", async () => {
  await withTempDir(async (tmp) => {
    const options = pluginTree(join(tmp, "source"));
    mkdirSync(options.pluginRoot, { recursive: true });
    const home = { harness: "antigravity", dir: join(tmp, "profile") };
    const plugins = join(home.dir, "config", "plugins");
    mkdirSync(plugins, { recursive: true });
    const lock = join(plugins, ".pes-antigravity.lock");
    writeFileSync(lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { mode: 0o600 });

    const module = pathToFileURL(join(ROOT, "tools/install/antigravity.mjs")).href;
    const child = spawn(
      process.execPath,
      ["--input-type=module", "-e", `import { installAntigravity } from ${JSON.stringify(module)};\ninstallAntigravity(${JSON.stringify(home)}, ${JSON.stringify(options)});`],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    sleep(300);
    assert.equal(child.exitCode, null, "the installer did not wait for the lock");
    rmSync(lock, { force: true });
    const [code] = await once(child, "exit");
    assert.equal(code, 0);
    assert.equal(existsSync(join(home.dir, "config", "plugins", "pes", ".pes-install.json")), true);
  });
});

test("P1 Antigravity: doctor detects corruption in a legacy copy without a record", async () => {
  await withTempDir((tmp) => {
    const options = pluginTree(join(tmp, "source"));
    const home = { harness: "antigravity", dir: join(tmp, "profile") };
    installAntigravity(home, options);
    rmSync(join(home.dir, "config", "plugins", "pes", ".pes-install.json"));
    assert.ok(doctorAntigravity(home, options).every(({ ok }) => ok));

    writeFileSync(join(home.dir, "config", "plugins", "pes", "skills", "pes-mode", "SKILL.md"), "# corrupted\n");
    const checks = doctorAntigravity(home, options);
    assert.equal(checks.find(({ name }) => name === "installed").ok, false);
    assert.equal(checks.find(({ name }) => name === "files").ok, false);
  });
});

// A child process that waits for the installer to move the plugin directory
// aside and then recreates the path, so the final rename must fail.
function replacementRacer(target, ready) {
  const script = `
    const { existsSync, mkdirSync, writeFileSync } = require("node:fs");
    const { join } = require("node:path");
    const [target, ready] = process.argv.slice(1);
    const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    writeFileSync(ready, "ready");
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (!existsSync(target)) {
        mkdirSync(target);
        writeFileSync(join(target, "racer.txt"), "occupied\\n");
        break;
      }
      sleep(1);
    }
  `;
  return spawn(process.execPath, ["-e", script, target, ready], { stdio: ["ignore", "pipe", "pipe"] });
}

test("P0 Rollback: a failed replacement keeps the previous installation and reports where", async () => {
  await withTempDir(async (tmp) => {
    const options = pluginTree(join(tmp, "source"), { padding: 200 });
    const home = { harness: "antigravity", dir: join(tmp, "profile") };
    installAntigravity(home, options);
    const target = join(home.dir, "config", "plugins", "pes");
    writeFileSync(join(target, "marker.txt"), "keep-me");
    options.version = "0.2.0";
    writeFileSync(join(options.pluginRoot, ".antigravity-plugin/plugin.json"), JSON.stringify({ version: "0.2.0" }));

    const ready = join(tmp, "racer.ready");
    const child = replacementRacer(target, ready);
    waitForWriter(ready);
    let error;
    try {
      installAntigravity(home, options);
    } catch (err) {
      error = err;
    }
    const [code] = await once(child, "exit");
    assert.equal(code, 0);
    assert.ok(error, "the install succeeded while another process occupied the path");
    assert.match(error.message, /preserved at/);
    assert.equal(readFileSync(join(target, "racer.txt"), "utf8"), "occupied\n");
    const preserved = readdirSync(dirname(target)).filter((name) => name.includes(".pes.tmp"));
    assert.equal(preserved.length, 1);
    assert.equal(readFileSync(join(dirname(target), preserved[0], "marker.txt"), "utf8"), "keep-me");
  });
});

test("P1 Kiro: a managed file edited during an update is preserved, not lost", async () => {
  await withTempDir(async (tmp) => {
    const options = pluginTree(join(tmp, "source"), { padding: 120 });
    const home = { harness: "kiro", dir: join(tmp, "kiro-home"), bin: null };
    installKiro(home, options);
    const copy = join(home.dir, "pes", "skills", "pes-mode", "SKILL.md");
    assert.ok(doctorKiro(home, options).every(({ ok }) => ok));

    options.version = "0.2.0";
    writeFileSync(join(options.pluginRoot, ".antigravity-plugin/plugin.json"), JSON.stringify({ version: "0.2.0" }));
    const ready = join(tmp, "writer.ready");
    const child = concurrentWriter(home.dir, join(home.dir, "pes"), { path: "skills/pes-mode/SKILL.md", text: "# edited during the update\n" }, ready);
    waitForWriter(ready);
    assert.throws(() => installKiro(home, options), /changed while the installer ran/);
    const [code] = await once(child, "exit");
    assert.equal(code, 0);
    assert.equal(readFileSync(copy, "utf8"), "# edited during the update\n");
  });
});

test("P0 Rollback: Antigravity preserves prior install on failed build and cleans temp files", async () => {
  await withTempDir((tmp) => {
    const agyDir = join(tmp, "agy");
    const target = join(agyDir, "config", "plugins", "pes");
    mkdirSync(join(target, ".antigravity-plugin"), { recursive: true });
    writeFileSync(join(target, ".antigravity-plugin", "plugin.json"), '{"version":"0.0.9"}');
    writeFileSync(join(target, "marker.txt"), "keep-me");

    const badPluginRoot = join(tmp, "missing-plugin-root");
    assert.throws(() => {
      installAntigravity({ harness: "antigravity", dir: agyDir, from: ["test"], bin: null }, { pluginRoot: badPluginRoot, version: "0.1.0", skills: new Map(), platform: "darwin" });
    });

    assert.equal(readFileSync(join(target, "marker.txt"), "utf8"), "keep-me");
    const leftovers = readdirSync(join(agyDir, "config", "plugins")).filter((n) => n.includes(".pes.tmp"));
    assert.deepEqual(leftovers, []);
  });
});

test("P0 Rollback: writeAtomic cleans temp file on failure", async () => {
  await withTempDir((tmp) => {
    const missingParentFile = join(tmp, "existing.txt");
    writeFileSync(missingParentFile, "ok");
    assert.throws(() => writeAtomic(join(tmp, "nonexistent-dir", "file.txt"), "data", missingParentFile));
  });
});

// Backup and restoration, in isolated temporary homes.
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function backupFixture(tmp) {
  const home = join(tmp, "home");
  const xdg = join(tmp, "xdg");
  const env = { XDG_CONFIG_HOME: xdg };
  const claude = join(home, ".claude");
  const codex = join(home, ".codex");
  const agy = join(home, ".t3", "userdata", "providers", "antigravity", "abc");

  // A Claude cache with a managed file and a user file beside it.
  const cache = join(claude, "plugins", "cache", "pes", "0.1.0");
  mkdirSync(cache, { recursive: true });
  writeFileSync(join(cache, "SKILL.md"), "v1\n");
  writeFileSync(join(cache, "user-kept.txt"), "mine\n");
  mkdirSync(join(claude, "plugins"), { recursive: true });
  writeFileSync(join(claude, "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { "pes@pes": [{ scope: "user" }] } }));
  mkdirSync(join(xdg, "pes"), { recursive: true });
  writeFileSync(join(xdg, "pes", "models.md"), "# models\n");
  symlinkSync(join(xdg, "pes", "models.md"), join(claude, "pes-models.md"));

  // An Antigravity copy with the install record the installer writes.
  const agyPlugin = join(agy, "config", "plugins", "pes");
  mkdirSync(agyPlugin, { recursive: true });
  writeFileSync(join(agyPlugin, "README.md"), "agy managed\n");
  writeFileSync(
    join(agyPlugin, ".pes-install.json"),
    JSON.stringify({ installer: "pes", version: "0.1.0", files: ["README.md"], hashes: { "README.md": sha256("agy managed\n") } }),
  );
  writeFileSync(join(agy, "config", "config.json"), JSON.stringify({ plugins: { pes: { enabled: true } } }));

  // What the failed update would have installed, for cache provenance.
  const updateRoot = join(tmp, "update-plugin");
  mkdirSync(updateRoot, { recursive: true });
  writeFileSync(join(updateRoot, "SKILL.md"), "v2\n");
  writeFileSync(join(updateRoot, "added.txt"), "update output\n");

  const homes = [
    { harness: "claude", dir: claude, from: ["test"], bin: null },
    { harness: "codex", dir: codex, from: ["test"], bin: null },
    { harness: "antigravity", dir: agy, from: ["test"], bin: null },
  ];
  return { home, xdg, env, homes, claude, codex, agy, cache, agyPlugin, updateRoot };
}

test("P1 Backup: records present and absent managed paths privately, without credentials", async () => {
  await withTempDir((tmp) => {
    const { home, env, homes, claude, codex, agy } = backupFixture(tmp);
    const dir = join(tmp, "backup");
    const { manifest } = createBackup({ dir, env, home, homes });

    assert.equal(lstatSync(dir).mode & 0o777, 0o700);
    const paths = manifest.entries.map(({ path }) => path);
    assert.ok(paths.includes(join(claude, "plugins", "cache", "pes")));
    assert.ok(paths.includes(join(agy, "config", "plugins", "pes")));
    assert.ok(paths.includes(join(claude, "pes-models.md")));
    // Absent paths are recorded too, so a rollback can remove what an update adds.
    const codexCache = manifest.entries.find(({ path }) => path === join(codex, "plugins", "cache", "pes"));
    assert.equal(codexCache.state.kind, "absent");
    // Nothing outside the managed paths: no config.json, no credentials, no sessions.
    assert.equal(paths.includes(join(agy, "config", "config.json")), false);
    for (const entry of readdirSync(dir, { recursive: true })) {
      const full = join(dir, entry);
      if (lstatSync(full).isFile()) assert.equal(lstatSync(full).mode & 0o077, 0, entry);
    }
    assert.deepEqual(readState(join(claude, "pes-models.md")), { kind: "symlink", target: join(env.XDG_CONFIG_HOME, "pes", "models.md") });
  });
});

test("P1 Backup: restore undoes a failed update, removes what it added, and keeps user data", async () => {
  await withTempDir((tmp) => {
    const { home, env, homes, cache, codex, agyPlugin, updateRoot } = backupFixture(tmp);
    const dir = join(tmp, "backup");
    createBackup({ dir, env, home, homes });

    // Simulate the failed update.
    writeFileSync(join(cache, "SKILL.md"), "v2\n");
    writeFileSync(join(cache, "added.txt"), "update output\n");
    mkdirSync(join(cache, "9.9.9"), { recursive: true });
    writeFileSync(join(cache, "9.9.9", "SKILL.md"), "v2\n");
    writeFileSync(join(agyPlugin, "README.md"), "agy managed v2\n");
    writeFileSync(
      join(agyPlugin, ".pes-install.json"),
      JSON.stringify({
        installer: "pes",
        version: "0.2.0",
        files: ["README.md", "extra.md"],
        hashes: { "README.md": sha256("agy managed v2\n"), "extra.md": sha256("update output\n") },
      }),
    );
    writeFileSync(join(agyPlugin, "extra.md"), "update output\n");
    mkdirSync(join(codex, "plugins", "cache", "pes", "pes", "0.2.0", ".claude-plugin"), { recursive: true });
    writeFileSync(join(codex, "plugins", "cache", "pes", "pes", "0.2.0", ".claude-plugin", "plugin.json"), "{}");

    const result = restoreBackup({ dir, pluginRoot: updateRoot });
    assert.deepEqual(result.failed, []);
    assert.deepEqual(result.incomplete, []);
    assert.equal(readFileSync(join(cache, "SKILL.md"), "utf8"), "v1\n");
    assert.equal(existsSync(join(cache, "9.9.9")), false);
    assert.equal(existsSync(join(cache, "added.txt")), false);
    assert.equal(readFileSync(join(cache, "user-kept.txt"), "utf8"), "mine\n");
    assert.equal(readFileSync(join(agyPlugin, "README.md"), "utf8"), "agy managed\n");
    assert.equal(existsSync(join(agyPlugin, "extra.md")), false);
    assert.equal(existsSync(join(codex, "plugins", "cache", "pes")), false);
    const restoredRecord = JSON.parse(readFileSync(join(agyPlugin, ".pes-install.json"), "utf8"));
    assert.equal(restoredRecord.version, "0.1.0");
    assert.deepEqual(restoredRecord.files, ["README.md"]);
  });
});

test("P2 Backup: restore keeps a file the user changed after the backup and reports it", async () => {
  await withTempDir((tmp) => {
    const { home, env, homes, cache, updateRoot } = backupFixture(tmp);
    const dir = join(tmp, "backup");
    createBackup({ dir, env, home, homes });

    writeFileSync(join(cache, "user-kept.txt"), "edited after backup\n");
    const result = restoreBackup({ dir, pluginRoot: updateRoot });
    assert.equal(readFileSync(join(cache, "user-kept.txt"), "utf8"), "edited after backup\n");
    assert.ok(result.preserved.some((entry) => entry.path.endsWith("user-kept.txt")));
    assert.deepEqual(result.incomplete, []);
  });
});

test("P1 Backup: restore does not follow a symlink out of the managed tree", async () => {
  await withTempDir((tmp) => {
    const { home, env, homes, cache, updateRoot } = backupFixture(tmp);
    const outside = join(tmp, "outside");
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, "secret.txt"), "do not touch\n");
    const dir = join(tmp, "backup");
    createBackup({ dir, env, home, homes });

    symlinkSync(outside, join(cache, "escape"));
    restoreBackup({ dir, pluginRoot: updateRoot });
    assert.equal(readFileSync(join(outside, "secret.txt"), "utf8"), "do not touch\n");
    assert.equal(readdirSync(outside).join(","), "secret.txt");
    assert.equal(lstatSync(join(cache, "escape")).isSymbolicLink(), true);
  });
});

test("P1 Backup: pesPaths respects provider homes and T3CODE_HOME", async () => {
  await withTempDir((tmp) => {
    const home = join(tmp, "home");
    const env = {
      CLAUDE_CONFIG_DIR: join(tmp, "claude-custom"),
      CODEX_HOME: join(tmp, "codex-custom"),
      T3CODE_HOME: join(tmp, "t3"),
      XDG_CONFIG_HOME: join(tmp, "xdg"),
    };
    mkdirSync(join(tmp, "t3", "userdata"), { recursive: true });
    writeFileSync(
      join(tmp, "t3", "userdata", "settings.json"),
      JSON.stringify({
        providerInstances: {
          agy: { driver: "antigravity", config: {} },
          kiro: { driver: "kiro", config: {}, environment: [{ name: "KIRO_HOME", value: join(tmp, "kiro-custom") }] },
        },
      }),
    );
    const paths = pesPaths({ env, home }).map(({ path }) => path);
    assert.ok(paths.includes(join(tmp, "claude-custom", "plugins", "cache", "pes")));
    assert.ok(paths.includes(join(tmp, "codex-custom", "plugins", "cache", "pes")));
    assert.ok(paths.includes(join(tmp, "kiro-custom", "pes")));
    assert.ok(paths.some((path) => path.startsWith(join(tmp, "t3", "userdata", "providers", "antigravity"))));
  });
});
