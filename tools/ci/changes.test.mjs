import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { PRESERVED_FILES as SYNC_PRESERVED_FILES } from "../sync-upstream.mjs";
import { JOB_IDS } from "./gate.mjs";
import {
  ALL_JOBS,
  CORE,
  MACOS,
  PRESERVED_FILES,
  STATECHART,
  UPSTREAM,
  WATCH_PR,
  WINDOWS,
  classifyPath,
  collectChangedFiles,
  parseNameStatus,
  selectSuites,
} from "./changes.mjs";

const jobs = (...paths) => selectSuites(paths).requiredJobs;

test("documentation-only changes run core verification on Node 20", () => {
  const result = selectSuites(["docs/ci.md", "README.md"]);
  assert.equal(result.mode, "targeted");
  assert.deepEqual(result.requiredJobs, [CORE]);
  assert.deepEqual(result.nodeMatrix, ["20"]);
  assert.match(result.reason, /documentation-only/);
});

test("skill and prompt changes run core distribution validation and upstream regeneration", () => {
  const result = selectSuites(["plugins/pes/skills/pes-mode/SKILL.md"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM]);
  assert.deepEqual(result.nodeMatrix, ["20"]);
});

test("statechart runtime changes select the maintainer suite, upstream, and both Node versions", () => {
  const result = selectSuites(["plugins/pes/skills/statechart/scripts/pipeline.ts"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, STATECHART]);
  assert.deepEqual(result.nodeMatrix, ["20", "22"]);
});

test("statechart test changes select the maintainer suite without upstream regeneration", () => {
  const result = selectSuites(["tests/statechart/chart.test.ts"]);
  assert.deepEqual(result.requiredJobs, [CORE, STATECHART]);
  assert.deepEqual(result.nodeMatrix, ["20", "22"]);
});

test("watch-pr changes select the Bun suite and both Node versions", () => {
  const result = selectSuites(["plugins/pes/skills/pes-mode/scripts/watch-pr/policy.ts"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, WATCH_PR]);
  assert.deepEqual(result.nodeMatrix, ["20", "22"]);
});

test("watch-pr package and lock changes select the Bun suite", () => {
  assert.deepEqual(jobs("plugins/pes/skills/pes-mode/scripts/package.json"), [
    CORE,
    UPSTREAM,
    WATCH_PR,
  ]);
  assert.deepEqual(jobs("plugins/pes/skills/pes-mode/scripts/bun.lock"), [
    CORE,
    UPSTREAM,
    WATCH_PR,
  ]);
});

test("installer changes select both platform suites", () => {
  const result = selectSuites(["tools/install/homes.mjs"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, MACOS, WINDOWS]);
  assert.deepEqual(result.nodeMatrix, ["20", "22"]);
});

test("macOS shell hook changes select macOS, not Windows", () => {
  const result = selectSuites(["plugins/pes/hooks/session-start.sh"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, MACOS]);
  assert.deepEqual(result.nodeMatrix, ["20"]);
});

test("Windows PowerShell hook changes select Windows, not macOS", () => {
  const result = selectSuites(["plugins/pes/hooks/session-start.ps1"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, WINDOWS]);
  assert.deepEqual(result.nodeMatrix, ["20"]);
});

test("codex-hooks.json selects both platform suites because it carries both commands", () => {
  const result = selectSuites(["plugins/pes/hooks/codex-hooks.json"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, MACOS, WINDOWS]);
  assert.deepEqual(result.nodeMatrix, ["20", "22"]);
});

test("shared installer and hook-trust dependencies select both platform suites", () => {
  for (const path of ["tools/plugin.mjs", "tools/frozen-hooks.json"]) {
    const result = selectSuites([path]);
    assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, MACOS, WINDOWS], path);
    assert.deepEqual(result.nodeMatrix, ["20", "22"], path);
    assert.ok(!result.requiredJobs.includes(STATECHART), path);
    assert.ok(!result.requiredJobs.includes(WATCH_PR), path);
  }
});

test("session-start-context.md is treated as a direct input to both hook adapters", () => {
  const result = selectSuites(["plugins/pes/hooks/session-start-context.md"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, MACOS, WINDOWS]);
  assert.deepEqual(result.nodeMatrix, ["20"]);
});

test("Windows hook test inputs select the Windows parser and adapter", () => {
  assert.deepEqual(jobs("tools/test-windows.ps1"), [CORE, WINDOWS]);
  for (const path of [
    ".claude-plugin/marketplace.json",
    "plugins/pes/.claude-plugin/plugin.json",
    "plugins/pes/.codex-plugin/plugin.json",
    "plugins/pes/.antigravity-plugin/plugin.json",
  ]) {
    const result = selectSuites([path]);
    assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, WINDOWS], path);
  }
});

test("upstream-managed prose changes select upstream but stay on Node 20", () => {
  const result = selectSuites(["vendor/tstack/skills/file-pr/SKILL.md"]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM]);
  assert.deepEqual(result.nodeMatrix, ["20"]);
});

test("workflow changes run the complete matrix", () => {
  const result = selectSuites([".github/workflows/ci.yml"]);
  assert.equal(result.mode, "full");
  assert.deepEqual(result.requiredJobs, ALL_JOBS);
  assert.deepEqual(result.nodeMatrix, ["20", "22"]);
});

test("version, lock, and CI script changes run the complete matrix", () => {
  for (const path of [
    "VERSION",
    "upstream.lock.yaml",
    "tools/validate-pes.mjs",
    "tools/test-hardening.mjs",
    "tools/sync-upstream.mjs",
    "tools/verify-upstream.mjs",
    "tools/ci/gate.mjs",
  ]) {
    const result = selectSuites([path]);
    assert.equal(result.mode, "full", path);
    assert.deepEqual(result.requiredJobs, ALL_JOBS, path);
  }
});

test("renamed files are classified by both old and new paths", () => {
  const files = parseNameStatus(
    "R100\0plugins/pes/skills/statechart/scripts/old.ts\0plugins/pes/skills/statechart/scripts/new.ts\0",
  );
  assert.deepEqual(files, [
    "plugins/pes/skills/statechart/scripts/new.ts",
    "plugins/pes/skills/statechart/scripts/old.ts",
  ]);
  assert.ok(selectSuites(files).requiredJobs.includes(STATECHART));
});

test("deleted files still select the suite they used to exercise", () => {
  const files = parseNameStatus("D\0plugins/pes/skills/pes-mode/scripts/watch-pr/policy.ts\0");
  assert.deepEqual(files, ["plugins/pes/skills/pes-mode/scripts/watch-pr/policy.ts"]);
  assert.ok(selectSuites(files).requiredJobs.includes(WATCH_PR));
});

test("multiple unrelated changes select the union of suites", () => {
  const result = selectSuites([
    "docs/ci.md",
    "plugins/pes/skills/statechart/scripts/pipeline.ts",
    "tools/install/homes.mjs",
  ]);
  assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM, STATECHART, MACOS, WINDOWS]);
  assert.deepEqual(result.nodeMatrix, ["20", "22"]);
});

test("unknown paths fail closed to full CI", () => {
  const result = selectSuites(["mystery/file.bin"]);
  assert.equal(result.mode, "full");
  assert.deepEqual(result.unknown, ["mystery/file.bin"]);
  assert.deepEqual(result.requiredJobs, ALL_JOBS);
  assert.match(result.reason, /unclassified/);
});

test("an empty change set fails closed to full CI", () => {
  const result = selectSuites([]);
  assert.equal(result.mode, "full");
  assert.match(result.reason, /empty/);
});

test("non-pull-request events run the complete matrix", () => {
  for (const event of ["push", "workflow_dispatch", "merge_group", "schedule"]) {
    const result = selectSuites(["docs/ci.md"], { event });
    assert.equal(result.mode, "full", event);
    assert.deepEqual(result.requiredJobs, ALL_JOBS, event);
  }
});

test("malformed diffs throw instead of guessing", () => {
  assert.throws(() => parseNameStatus("X\0path\0"), /unexpected git diff status/);
  assert.throws(() => parseNameStatus("M\0"), /truncated git diff entry/);
  assert.throws(() => parseNameStatus("R100\0only-old-path\0"), /truncated git diff entry/);
});

test("missing git history throws instead of under-selecting", () => {
  assert.throws(() => collectChangedFiles({ base: "", head: "" }), /base and head are required/);
  assert.throws(
    () =>
      collectChangedFiles({
        base: "a".repeat(40),
        head: "b".repeat(40),
        run: () => {
          throw new Error("not found");
        },
      }),
    /missing commit object/,
  );
});

test("preserved PES-owned files do not select upstream regeneration", () => {
  const evidence = selectSuites([
    "plugins/pes/skills/pr-visual-evidence/scripts/evidence.mjs",
  ]);
  assert.deepEqual(evidence.requiredJobs, [CORE]);
  assert.deepEqual(evidence.nodeMatrix, ["20", "22"]);
  assert.ok(!evidence.requiredJobs.includes(UPSTREAM));

  const readme = selectSuites(["plugins/pes/README.md"]);
  assert.deepEqual(readme.requiredJobs, [CORE]);
  assert.deepEqual(readme.nodeMatrix, ["20"]);

  const installer = selectSuites(["tools/install/antigravity.mjs"]);
  assert.deepEqual(installer.requiredJobs, [CORE, MACOS, WINDOWS]);
  assert.ok(!installer.requiredJobs.includes(UPSTREAM));

  const kiro = selectSuites(["tools/install/kiro.mjs"]);
  assert.deepEqual(kiro.requiredJobs, [CORE, MACOS, WINDOWS]);
  assert.ok(!kiro.requiredJobs.includes(UPSTREAM));

  const progress = selectSuites([
    "plugins/pes/skills/pes-mode/scripts/live-progress/progress.mjs",
  ]);
  assert.deepEqual(progress.requiredJobs, [CORE]);
  assert.deepEqual(progress.nodeMatrix, ["20", "22"]);

  const icon = selectSuites(["plugins/pes/assets/pes-icon.png"]);
  assert.deepEqual(icon.requiredJobs, [CORE]);
  assert.deepEqual(icon.nodeMatrix, ["20"]);
});

test("the selector preserved list matches tools/sync-upstream.mjs", () => {
  assert.deepEqual([...PRESERVED_FILES].sort(), [...SYNC_PRESERVED_FILES].sort());
});

test("selector jobs and gate expected jobs stay in step", () => {
  assert.deepEqual(ALL_JOBS, JOB_IDS);
});

test("documentation, license, and config changes stay on Node 20", () => {
  for (const path of [
    "LICENSE",
    "LICENSE-cursor-team-kit",
    "THIRD_PARTY_NOTICES.md",
    "config/policy.md",
    "docs/architecture.md",
    "plugins/pes/skills/pes-setup/SKILL.md",
  ]) {
    const result = selectSuites([path]);
    assert.deepEqual(result.nodeMatrix, ["20"], path);
    assert.ok(result.requiredJobs.includes(CORE), path);
  }
});

test("managed fixtures and non-Windows manifests select upstream without platform suites", () => {
  for (const path of [
    ".agents/plugins/marketplace.json",
    "tools/fixtures/t3-pstack.json",
    "plugins/pes/models.json",
  ]) {
    const result = selectSuites([path]);
    assert.deepEqual(result.requiredJobs, [CORE, UPSTREAM], path);
  }
});

test("platform-specific installer branches select only the platforms they affect", () => {
  assert.deepEqual(jobs("tools/backup.mjs"), [CORE, MACOS]);
  assert.deepEqual(jobs("plugins/pes/skills/pes-setup/scripts/save-sheet.mjs"), [
    CORE,
    MACOS,
  ]);
  assert.ok(!jobs("plugins/pes/skills/pes-setup/SKILL.md").includes(MACOS));
});

test("assets and non-code fixtures do not trigger the Node 22 compatibility job", () => {
  assert.deepEqual(selectSuites(["plugins/pes/assets/pes-icon.png"]).nodeMatrix, ["20"]);
  assert.deepEqual(
    selectSuites(["tests/statechart/corpus/Counter/Counter.tla"])
      .nodeMatrix,
    ["20"],
  );
});

test("known core-only metadata stays targeted", () => {
  const result = selectSuites([".gitignore"]);
  assert.deepEqual(result.requiredJobs, [CORE]);
  assert.deepEqual(result.nodeMatrix, ["20"]);
});

test("classifyPath keeps the preserved override ahead of the managed tree", () => {
  const preserved = classifyPath("plugins/pes/skills/pr-visual-evidence/scripts/evidence.mjs");
  assert.equal(preserved.full, false);
  assert.equal(preserved.known, true);
  assert.ok(!preserved.suites.has(UPSTREAM));

  const managed = classifyPath("plugins/pes/skills/statechart/scripts/pipeline.ts");
  assert.ok(managed.suites.has(UPSTREAM));
  assert.ok(managed.suites.has(STATECHART));
});

test("the CLI writes parseable GitHub Actions outputs", () => {
  const dir = mkdtempSync(join(tmpdir(), "pes-ci-"));
  const output = join(dir, "github-output");
  try {
    execFileSync(
      process.execPath,
      [
        "tools/ci/changes.mjs",
        "--event",
        "pull_request",
        "--files",
        "docs/ci.md,plugins/pes/skills/statechart/scripts/pipeline.ts",
        "--github-output",
        output,
      ],
      { cwd: process.cwd(), encoding: "utf8" },
    );
    const values = {};
    for (const line of readFileSync(output, "utf8").trim().split("\n")) {
      const separator = line.indexOf("=");
      values[line.slice(0, separator)] = line.slice(separator + 1);
    }
    assert.equal(values.mode, "targeted");
    assert.deepEqual(JSON.parse(values.required_jobs), [CORE, UPSTREAM, STATECHART]);
    assert.deepEqual(JSON.parse(values.node_matrix), ["20", "22"]);
    assert.deepEqual(JSON.parse(values.unknown), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
