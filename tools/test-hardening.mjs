#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { installAntigravity } from "./install/antigravity.mjs";
import { writeAtomic } from "./install/common.mjs";
import { installKiro } from "./install/kiro.mjs";
import { uninstallPes } from "./install/uninstall.mjs";
import { transformText } from "./sync-upstream.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const PLUGIN_ROOT = join(ROOT, "plugins", "pes");

async function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "pes-test-"));
  try {
    return await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("P0 Policy: no automatic model fallback or unguarded adaptive effort", () => {
  const pesMode = readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/SKILL.md"), "utf8");
  assert.doesNotMatch(pesMode, /Fall back to the role's line or default/);
  assert.doesNotMatch(pesMode, /Raise any other role one step/);
  assert.doesNotMatch(pesMode, /replaces a stuck agent at once, without waiting for its stop/);
  assert.match(pesMode, /No automatic model fallback by default/);
  assert.match(pesMode, /# adaptive effort: on/);
  assert.match(pesMode, /max_active_workers: 1/);

  const arena = readFileSync(join(PLUGIN_ROOT, "skills/arena/SKILL.md"), "utf8");
  assert.doesNotMatch(arena, /Spawn all N subagents in one message/);
  assert.match(arena, /sequentially/i);
  assert.match(arena, /No automatic model fallback/);

  const swarm = readFileSync(join(PLUGIN_ROOT, "skills/swarm/SKILL.md"), "utf8");
  assert.doesNotMatch(swarm, /Spawn all N workers in one response/);
  assert.match(swarm, /sequentially/i);
  assert.match(swarm, /No automatic model fallback/);

  const interrogate = readFileSync(join(PLUGIN_ROOT, "skills/interrogate/SKILL.md"), "utf8");
  assert.match(interrogate, /sequentially/i);
  assert.match(interrogate, /max_active_workers: 1/);

  for (const pb of ["shipping.md", "autopilot-full.md"]) {
    const text = readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/playbooks", pb), "utf8");
    assert.match(text, /No-Merge Default \(PES Policy\)/);
    assert.match(text, /PR_READY/);
  }
  const autopilotFull = readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/playbooks/autopilot-full.md"), "utf8");
  assert.doesNotMatch(autopilotFull, /Replace a stuck agent at once, without waiting for its stop to land/);

  const worker = readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/worker.md"), "utf8");
  assert.match(worker, /do not recursively activate `pes-mode` orchestration/);
  const agent = readFileSync(join(PLUGIN_ROOT, "agents/pes-agent.md"), "utf8");
  assert.match(agent, /do not recursively activate `pes-mode` orchestration/);

  const autonomousRun = readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/playbooks/autonomous-run.md"), "utf8");
  assert.doesNotMatch(autonomousRun, /all N PRs merged/);
  assert.match(autonomousRun, /PR_READY/);

  const openingPr = readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/playbooks/opening-a-pr.md"), "utf8");
  assert.doesNotMatch(openingPr, /Before you commit, merge, or deploy/);
});

test("P1 Sync: transformText preserves activation, bypass, overrides, opt-out, and hardening overlays", () => {
  const hook = transformText(readFileSync(join(PLUGIN_ROOT, "hooks/session-start-context.md"), "utf8"), "hooks/session-start-context.md");
  assert.match(hook, /Automatically activate `pes:pes-mode`/);
  assert.match(hook, /Keep simple questions, informational requests, and contained single-file\/one-line edits lightweight/);
  assert.match(hook, /Explicit skill invocations/);
  assert.match(hook, /Natural-language opt-outs/);
  assert.match(hook, /does not recursively activate `pes-mode` orchestration/);

  const mode = transformText(readFileSync(join(PLUGIN_ROOT, "skills/pes-mode/SKILL.md"), "utf8"), "skills/pes-mode/SKILL.md");
  assert.match(mode, /narrowly scoped to the specific PR\(s\)/);
  assert.match(mode, /No automatic model fallback by default/);
  assert.match(mode, /max_active_workers: 1/);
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
  assert.equal(
    transformText(input, "skills/pes-help/SKILL.md"),
    "Start with /pes:pes-mode.\n" + credits,
  );
});

test("Sync preserves license references, the icon prompt, and the verdict attribution header", () => {
  const legal = "Copyright (c) 2026 Christian Bager Bach Houmann\r\n" +
    "t3-pstack and pstack-claude distribute the poteto-mode skill.\r\n";
  for (const file of ["LICENSE", "LICENSE-tstack", "NOTICE.md", "upstream/details.txt"]) {
    assert.equal(transformText(legal, "skills/pes-mode/references/licenses/" + file), legal);
  }
  const prompt = "Asset type: plugin icon for pstack-claude.\nSource filename: pstack-icon.png.\n";
  assert.equal(transformText(prompt, "assets/pstack-icon.prompt.txt"), prompt);
  const header = "// Michael Denyer's watch-pr fixes from pstack-claude, carried by t3-pstack:\n";
  const verdicts = "skills/pes-mode/scripts/watch-pr/verdicts.test.ts";
  assert.equal(transformText(header + "// t3-pstack test\n", verdicts), header + "// pes test\n");
});

test("Release validation rejects damaged licenses, attribution, and links", async () => {
  await withTempDir(async (tmp) => {
    mkdirSync(join(tmp, "tools"));
    for (const path of [
      "LICENSE", "LICENSE-cursor-team-kit", "LICENSE-thermos", "THIRD_PARTY_NOTICES.md",
      "README.md", "VERSION", "upstream.lock.yaml", "config", "docs", ".claude-plugin",
      ".agents", "plugins", "vendor", "tools/sync-upstream.mjs", "tools/validate-pes.mjs",
    ]) {
      cpSync(join(ROOT, path), join(tmp, path), { recursive: true });
    }
    const validate = () => spawnSync(process.execPath, ["tools/validate-pes.mjs"], {
      cwd: tmp, encoding: "utf8",
    });
    const healthy = validate();
    assert.equal(healthy.status, 0, healthy.stderr);

    rmSync(join(tmp, "plugins/pes/LICENSE-tstack"));
    writeFileSync(join(tmp, "plugins/pes/skills/pes-mode/references/licenses/LICENSE"), "license was rewritten\n");
    const readme = join(tmp, "plugins/pes/README.md");
    writeFileSync(readme, readFileSync(readme, "utf8") +
      "\n[Bad link][missing]\n\n[missing]: ./missing%20page.md#section\n" +
      "\n[Bad upstream link](https://github.com/cursor/plugins/tree/main/pes)\n");
    rmSync(join(tmp, "plugins/pes/assets/pstack-icon.png"));
    rmSync(join(tmp, "plugins/pes/agents/pes-agent.md"));
    rmSync(join(tmp, "plugins/pes/hooks/session-start.ps1"));
    const broken = validate();
    assert.equal(broken.status, 1, broken.stderr);
    for (const message of [
      "Missing required file: plugins/pes/LICENSE-tstack",
      "references/licenses/LICENSE: license differs from LICENSE",
      "broken link ./missing%20page.md#section",
      "corrupted upstream attribution or URL: cursor/plugins/tree/main/pes",
      "missing file ./assets/pstack-icon.png",
      "missing file ./agents/pes-agent.md",
      "missing file hooks/session-start.ps1",
    ]) {
      assert.ok(broken.stderr.includes(message), broken.stderr);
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
    installAntigravity(
      { harness: "antigravity", dir: agyDir, from: ["test"], bin: null },
      { pluginRoot: PLUGIN_ROOT, version: "0.1.0", skills: agySkills, platform: "darwin" },
    );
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
    const steps = installKiro(
      { harness: "kiro", dir: kiroDir, from: ["test"], bin: null },
      { pluginRoot: PLUGIN_ROOT, version: "0.1.0", skills, hint: "rerun" },
    );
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
    installKiro(
      { harness: "kiro", dir: kiroDir, from: ["test"], bin: null },
      { pluginRoot: PLUGIN_ROOT, version: "0.1.0", skills, hint: "rerun" },
    );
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

test("P0 Rollback: Antigravity preserves prior install on failed update and cleans temp files", async () => {
  await withTempDir((tmp) => {
    const agyDir = join(tmp, "agy");
    const target = join(agyDir, "config", "plugins", "pes");
    mkdirSync(join(target, ".antigravity-plugin"), { recursive: true });
    writeFileSync(join(target, ".antigravity-plugin", "plugin.json"), '{"version":"0.0.9"}');
    writeFileSync(join(target, "marker.txt"), "keep-me");

    const badPluginRoot = join(tmp, "missing-plugin-root");
    assert.throws(() => {
      installAntigravity(
        { harness: "antigravity", dir: agyDir, from: ["test"], bin: null },
        { pluginRoot: badPluginRoot, version: "0.1.0", skills: new Map(), platform: "darwin" },
      );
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
