import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import {
  addArtifact,
  checkEvidence,
  detectCapabilities,
  inferChangeType,
  initManifest,
  markReviewed,
  noteVerification,
  publishEvidence,
  readManifest,
  renderSection,
  selectEvidence,
  setCandidate,
  upsertSection,
  writeManifest,
} from "./evidence.mjs";
import { PRESERVED_FILES } from "../../../../../tools/sync-upstream.mjs";

const ROOT = resolve(import.meta.dirname, "../../../../..");
const BASE = "a".repeat(40);
const CANDIDATE = "b".repeat(40);
const OTHER = "c".repeat(40);
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lY5JtQAAAABJRU5ErkJggg==",
  "base64",
);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64, 1)]);

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "pes-evidence-test-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function writePng(dir, name = "shot.png") {
  const path = join(dir, name);
  writeFileSync(path, PNG);
  return path;
}

function writeWebm(dir, name = "demo.webm") {
  const path = join(dir, name);
  writeFileSync(path, WEBM);
  return path;
}

function manifestFor(dir, { change = "ui-redesign", baselineNa = false } = {}) {
  return initManifest(dir, { base: BASE, change, "baseline-na": baselineNa });
}

function addVisualPair(dir, manifest) {
  const before = writePng(dir, "before.png");
  const after = writePng(dir, "after.png");
  addArtifact(dir, manifest, { kind: "screenshot", role: "before", file: before, label: "Before" });
  addArtifact(dir, manifest, { kind: "screenshot", role: "after", file: after, label: "After" });
  writeManifest(dir, manifest);
}

function fakeGh(dir, { version = "2.105.0", attachHelp = true, auth = true } = {}) {
  const script = join(dir, "gh");
  const state = join(dir, "gh-state.json");
  writeFileSync(script, `#!/usr/bin/env node
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const { basename } = require("node:path");
const statePath = process.env.FAKE_GH_STATE;
const read = () => JSON.parse(readFileSync(statePath, "utf8"));
const write = (value) => writeFileSync(statePath, JSON.stringify(value));
const args = process.argv.slice(2);
const state = read();
state.calls.push(args);
write(state);
const fail = new Set(String(process.env.FAKE_GH_FAIL || "").split(",").filter(Boolean));
if (args[0] === "--version") {
  console.log("gh version ${version} (2026-11-17)");
  process.exit(0);
}
if (args[0] === "auth") process.exit(${auth ? 0 : 1});
if (args[0] === "pr" && args[1] === "edit" && args.includes("--help")) {
  console.log(${JSON.stringify(attachHelp ? "USAGE\\n      --attach file   Attach an image or video file" : "USAGE")});
  process.exit(0);
}
if (args[0] === "pr" && args[1] === "view") {
  console.log(JSON.stringify({ body: state.body, headRefOid: state.headRefOid, url: state.url }));
  process.exit(0);
}
if (args[0] === "pr" && args[1] === "edit") {
  if (process.env.FAKE_GH_EDIT_FAIL === "1") { console.error("fake gh edit failed"); process.exit(1); }
  if (process.env.FAKE_GH_DROP_BODY === "1") { console.log(state.url); process.exit(0); }
  const bodyFile = args[args.indexOf("--body-file") + 1];
  let body = readFileSync(bodyFile, "utf8");
  const attaches = [];
  for (let index = 0; index < args.length; index += 1) if (args[index] === "--attach") attaches.push(args[index + 1]);
  const failures = [];
  for (const spec of attaches) {
    const [file, alt] = spec.split("#");
    const name = basename(file);
    if (fail.has(name)) { failures.push(name); continue; }
    const url = "https://github.com/user-attachments/assets/" + createHash("sha1").update(name).digest("hex").slice(0, 32);
    const video = /\\.(webm|mp4|mov)$/i.test(name);
    body = video ? body.replace("![](" + file + ")", url) : body.replace("](" + file + ")", "](" + url + ")");
    state.attachments[name] = url;
  }
  state.body = body;
  write(state);
  if (failures.length) { console.error("failed: " + failures.join(",")); process.exit(1); }
  console.log(state.url);
  process.exit(0);
}
console.error("unexpected fake gh call: " + args.join(" "));
process.exit(2);
`);
  chmodSync(script, 0o755);
  writeFileSync(state, JSON.stringify({ body: "Existing description.\n", headRefOid: CANDIDATE, url: "https://github.com/acme/repo/pull/1", attachments: {}, calls: [] }));
  process.env.FAKE_GH_STATE = state;
  return { script, state };
}

function callPublish(dir, gh, extra = {}) {
  return publishEvidence(dir, { repo: "acme/repo", pr: "1", gh, ...extra });
}

test("Evidence selection covers every change type and infers from paths", () => {
  assert.deepEqual(selectEvidence({ change: "ui-redesign" }).required, [
    { kind: "screenshot", role: "before" },
    { kind: "screenshot", role: "after" },
  ]);
  assert.equal(selectEvidence({ change: "animation" }).required[0].kind, "recording");
  assert.equal(selectEvidence({ change: "cli-tui" }).required[0].kind, "text");
  assert.equal(selectEvidence({ change: "backend-api" }).section, "Evidence");
  assert.equal(selectEvidence({ change: "performance" }).required.length, 2);
  assert.deepEqual(selectEvidence({ change: "refactor" }).required, []);
  assert.equal(selectEvidence({ change: "refactor" }).section, null);
  assert.equal(selectEvidence({ change: "docs" }).section, null);
  assert.equal(selectEvidence({ change: "other" }).section, "Evidence");

  assert.equal(inferChangeType(["src/components/Button.tsx"]), "ui-redesign");
  assert.equal(inferChangeType(["android/app/Main.kt"]), "mobile");
  assert.equal(inferChangeType(["electron/main.ts"]), "desktop");
  assert.equal(inferChangeType(["src/cli/run.ts"]), "cli-tui");
  assert.equal(inferChangeType(["server/routes/user.ts"]), "backend-api");
  assert.equal(inferChangeType(["bench/login.bench.ts"]), "performance");
  assert.equal(inferChangeType(["README.md"]), "docs");
  assert.equal(inferChangeType(["src/lib/math.ts"]), "refactor");
});

test("Baseline and candidate association rejects stale evidence", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir);
    addVisualPair(dir, manifest);
    assert.equal(manifest.candidate, null);
    assert.equal(checkEvidence(dir, manifest).ok, false);
    manifest.candidate = CANDIDATE;
    writeManifest(dir, manifest);
    assert.equal(checkEvidence(dir, manifest, { candidate: CANDIDATE }).ok, true);
    const stale = checkEvidence(dir, manifest, { candidate: OTHER });
    assert.equal(stale.ok, false);
    assert.match(stale.errors.join("\n"), /candidate/);
    assert.equal(checkEvidence(dir, manifest, { base: OTHER }).ok, false);
  });
});

test("Missing, empty, changed, and corrupted artifacts fail the check", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir);
    addVisualPair(dir, manifest);
    manifest.candidate = CANDIDATE;
    writeManifest(dir, manifest);
    const after = join(dir, "artifacts", "after.png");
    rmSync(after);
    let result = checkEvidence(dir, manifest);
    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /missing artifact/);

    addArtifact(dir, manifest, { kind: "screenshot", role: "after", file: writePng(dir, "after.png"), label: "After" });
    const valid = readFileSync(after);
    writeFileSync(after, Buffer.concat([valid, Buffer.from([1, 2, 3])]));
    result = checkEvidence(dir, manifest);
    assert.match(result.errors.join("\n"), /hash changed|size changed/);

    writeFileSync(after, valid);
    addArtifact(dir, manifest, { kind: "screenshot", role: "after", file: after, label: "After" });
    writeFileSync(after, valid.subarray(0, valid.length - 12));
    result = checkEvidence(dir, manifest);
    assert.match(result.errors.join("\n"), /hash changed|size changed|corrupted media/);

    const truncated = join(dir, "truncated.png");
    writeFileSync(truncated, valid.subarray(0, valid.length - 12));
    assert.throws(() => addArtifact(dir, manifest, { kind: "screenshot", role: "after", file: truncated }), /truncated|corrupted/);
    const empty = join(dir, "empty.png");
    writeFileSync(empty, Buffer.alloc(0));
    assert.throws(() => addArtifact(dir, manifest, { kind: "screenshot", role: "after", file: empty }), /empty/);
  });
});

test("Visual changes require before and after; new features allow no baseline", () => {
  withDir((dir) => {
    const bug = manifestFor(dir);
    addArtifact(dir, bug, { kind: "screenshot", role: "after", file: writePng(dir, "after.png"), label: "After" });
    bug.candidate = CANDIDATE;
    const missingBefore = checkEvidence(dir, bug);
    assert.equal(missingBefore.ok, false);
    assert.match(missingBefore.errors.join("\n"), /missing before screenshot/);

    const featureDir = join(dir, "feature");
    mkdirSync(featureDir, { recursive: true });
    const feature = manifestFor(featureDir, { change: "new-feature", baselineNa: true });
    addArtifact(featureDir, feature, { kind: "screenshot", role: "after", file: writePng(dir, "feature.png"), label: "After" });
    feature.candidate = CANDIDATE;
    assert.equal(checkEvidence(featureDir, feature).ok, true);
  });
});

test("Privacy review blocks secret-like content and only warns on acknowledged PII", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir, { change: "cli-tui" });
    addArtifact(dir, manifest, { kind: "terminal", role: "after", text: "login token=ghp_abcdefghijklmnopqrstuvwxyz123456", label: "Terminal" });
    writeManifest(dir, manifest);
    assert.throws(() => markReviewed(manifest, {}), /secret-like/);
    manifest.artifacts = [];
    addArtifact(dir, manifest, { kind: "terminal", role: "after", text: "contact test@example.com", label: "Terminal" });
    assert.throws(() => markReviewed(manifest, {}), /email/);
    markReviewed(manifest, { "acknowledge-pii": true });
    manifest.candidate = CANDIDATE;
    writeManifest(dir, manifest);
    assert.equal(checkEvidence(dir, manifest, { requirePrivacy: true }).ok, true);
  });
});

test("Rendering produces a before/after table, demo, text, and no duplicate Verification heading", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir);
    addVisualPair(dir, manifest);
    addArtifact(dir, manifest, { kind: "recording", role: "demo", file: writeWebm(dir), label: "Interaction demo" });
    addArtifact(dir, manifest, { kind: "terminal", role: "none", text: "all checks passed", label: "Terminal" });
    noteVerification(manifest, { label: "Authentication flow", result: "PASS" });
    manifest.candidate = CANDIDATE;
    const section = renderSection(manifest);
    assert.match(section, /## Visual Evidence/);
    assert.match(section, /\| Before \| After \|/);
    assert.match(section, /!\[Before\]\(\.\/artifacts\/before\.png\)/);
    assert.match(section, /### Demo/);
    assert.match(section, /### Terminal/);
    assert.match(section, /Authentication flow: PASS/);
    assert.doesNotMatch(section, /## Verification/);
    assert.match(section, /<!-- pes-evidence:start sha256:[0-9a-f]{64} -->/);
  });
});

test("Non-visual changes render text evidence and require a passing check", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir, { change: "refactor" });
    manifest.candidate = CANDIDATE;
    assert.equal(checkEvidence(dir, manifest).ok, false);
    noteVerification(manifest, { label: "Regression suite", result: "PASS" });
    const section = renderSection(manifest);
    assert.match(section, /## Evidence/);
    assert.match(section, /Regression suite: PASS/);
    assert.doesNotMatch(section, /screenshot|recording/i);
  });
});

test("Upsert preserves the existing body and never duplicates its own section", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir);
    addVisualPair(dir, manifest);
    manifest.candidate = CANDIDATE;
    const section = renderSection(manifest);
    const original = "## Why\n\nA reason.\n\n## Verification\n\n- tests: PASS\n";
    const first = upsertSection(original, section);
    assert.match(first, /^## Why/);
    assert.match(first, /## Verification/);
    assert.equal((first.match(/## Visual Evidence/g) || []).length, 1);
    const second = upsertSection(first, section);
    assert.equal((second.match(/<!-- pes-evidence:start/g) || []).length, 1);
    assert.equal((second.match(/## Visual Evidence/g) || []).length, 1);
    assert.equal(second, first);

    const withHeading = "## Visual Evidence\n\nHuman notes.\n";
    const inserted = upsertSection(withHeading, section);
    assert.match(inserted, /Human notes/);
    assert.equal((inserted.match(/## Visual Evidence/g) || []).length, 1);
    assert.equal((inserted.match(/<!-- pes-evidence:start/g) || []).length, 1);
    const insertedAgain = upsertSection(inserted, section);
    assert.equal(insertedAgain, inserted);
    assert.equal((insertedAgain.match(/## Visual Evidence/g) || []).length, 1);
  });
});

test("Verification detail is scanned for secrets before publication", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir, { change: "cli-tui" });
    addArtifact(dir, manifest, { kind: "terminal", role: "after", text: "all checks passed", label: "Terminal" });
    noteVerification(manifest, { label: "Auth", result: "PASS", detail: "token=ghp_abcdefghijklmnopqrstuvwxyz123456" });
    assert.throws(() => markReviewed(manifest, {}), /secret-like/);
  });
});

test("Animation accepts a demo recording and rejects a missing one", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir, { change: "animation" });
    manifest.candidate = CANDIDATE;
    assert.equal(checkEvidence(dir, manifest).ok, false);
    addArtifact(dir, manifest, { kind: "recording", role: "demo", file: writeWebm(dir), label: "Interaction demo" });
    assert.equal(checkEvidence(dir, manifest).ok, true);
  });
});

test("Changing the candidate clears candidate artifacts and verification but keeps the baseline", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir);
    addVisualPair(dir, manifest);
    addArtifact(dir, manifest, { kind: "recording", role: "demo", file: writeWebm(dir), label: "Interaction demo" });
    noteVerification(manifest, { label: "Regression suite", result: "PASS" });
    markReviewed(manifest, {});
    assert.equal(manifest.privacy.reviewed, true);

    const first = setCandidate(manifest, CANDIDATE);
    assert.equal(first.changed, true);
    assert.equal(first.preservedBaseline, 1);
    assert.equal(first.removedArtifacts, 2);
    assert.deepEqual(manifest.artifacts.map((artifact) => artifact.role), ["before"]);
    assert.deepEqual(manifest.verification, []);
    assert.equal(manifest.privacy.reviewed, false);
    assert.equal(manifest.base, BASE);

    addArtifact(dir, manifest, { kind: "screenshot", role: "after", file: writePng(dir, "new-after.png"), label: "After" });
    noteVerification(manifest, { label: "Regression suite", result: "PASS" });
    markReviewed(manifest, {});
    const second = setCandidate(manifest, OTHER);
    assert.equal(second.changed, true);
    assert.equal(second.removedArtifacts, 1);
    assert.deepEqual(manifest.artifacts.map((artifact) => artifact.role), ["before"]);
    assert.deepEqual(manifest.verification, []);
    assert.equal(manifest.privacy.reviewed, false);
    assert.equal(manifest.candidate, OTHER);
    assert.equal(checkEvidence(dir, manifest, { candidate: OTHER }).ok, false);
  });
});

test("Adding or replacing artifacts and changing verification invalidate privacy approval", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir, { change: "cli-tui" });
    addArtifact(dir, manifest, { kind: "terminal", role: "after", text: "first result", label: "Terminal" });
    noteVerification(manifest, { label: "Regression suite", result: "PASS" });
    markReviewed(manifest, {});
    assert.equal(manifest.privacy.reviewed, true);

    addArtifact(dir, manifest, { kind: "terminal", role: "none", text: "second result", label: "Notes" });
    assert.equal(manifest.privacy.reviewed, false);

    markReviewed(manifest, {});
    noteVerification(manifest, { label: "Regression suite", result: "FAIL" });
    assert.equal(manifest.privacy.reviewed, false);

    markReviewed(manifest, {});
    addArtifact(dir, manifest, { kind: "terminal", role: "after", text: "replaced result", label: "Terminal" });
    assert.equal(manifest.privacy.reviewed, false);
  });
});

test("Text-only publication fails when gh edit fails or the evidence section is absent", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir, { change: "cli-tui" });
    addArtifact(dir, manifest, { kind: "terminal", role: "after", text: "all checks passed", label: "Terminal" });
    noteVerification(manifest, { label: "Regression suite", result: "PASS" });
    manifest.candidate = CANDIDATE;
    markReviewed(manifest, {});
    writeManifest(dir, manifest);
    const gh = fakeGh(dir);
    const original = JSON.parse(readFileSync(gh.state, "utf8")).body;

    process.env.FAKE_GH_EDIT_FAIL = "1";
    try {
      assert.throws(() => callPublish(dir, gh.script, { textOnly: true }), /Evidence publication failed/);
      assert.equal(JSON.parse(readFileSync(gh.state, "utf8")).body, original);
    } finally {
      delete process.env.FAKE_GH_EDIT_FAIL;
    }

    process.env.FAKE_GH_DROP_BODY = "1";
    try {
      assert.throws(() => callPublish(dir, gh.script, { textOnly: true }), /evidence section is missing/);
      assert.equal(JSON.parse(readFileSync(gh.state, "utf8")).body, original);
    } finally {
      delete process.env.FAKE_GH_DROP_BODY;
    }
  });
});

test("Capability detection handles old gh, new gh, missing auth, and missing binaries", () => {
  withDir((dir) => {
    const old = fakeGh(dir, { version: "2.96.0", attachHelp: false });
    const oldCaps = detectCapabilities({ gh: old.script });
    assert.equal(oldCaps.available, true);
    assert.equal(oldCaps.attach, false);
    assert.match(oldCaps.reason, /2\.99/);

    const fresh = fakeGh(dir, { version: "2.105.0", attachHelp: true });
    const freshCaps = detectCapabilities({ gh: fresh.script });
    assert.equal(freshCaps.attach, true);
    assert.equal(freshCaps.authenticated, true);

    const unauthenticated = fakeGh(dir, { version: "2.105.0", attachHelp: true, auth: false });
    assert.equal(detectCapabilities({ gh: unauthenticated.script }).authenticated, false);
    assert.equal(detectCapabilities({ gh: join(dir, "does-not-exist") }).available, false);
  });
});

test("Publish attaches real media, preserves the body, and is idempotent", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir);
    addVisualPair(dir, manifest);
    addArtifact(dir, manifest, { kind: "recording", role: "demo", file: writeWebm(dir), label: "Interaction demo" });
    noteVerification(manifest, { label: "Authentication flow", result: "PASS" });
    manifest.candidate = CANDIDATE;
    markReviewed(manifest, { reviewer: "test" });
    writeManifest(dir, manifest);

    const gh = fakeGh(dir);
    const first = callPublish(dir, gh.script);
    assert.equal(first.status, "published");
    assert.equal(first.attachments, 3);
    const state = JSON.parse(readFileSync(gh.state, "utf8"));
    assert.match(state.body, /Existing description/);
    assert.match(state.body, /## Visual Evidence/);
    assert.equal((state.body.match(/https:\/\/github\.com\/user-attachments\/assets\//g) || []).length, 3);
    assert.doesNotMatch(state.body, /\.\/artifacts\//);
    const attachArgs = state.calls.flatMap((args) => args.filter((arg) => arg.startsWith("./artifacts/")));
    assert.ok(attachArgs.some((arg) => arg.startsWith("./artifacts/before-page.png#") || arg.startsWith("./artifacts/before.png#")));
    assert.ok(attachArgs.some((arg) => arg === "./artifacts/demo.webm"));

    const editCalls = state.calls.filter((args) => args[0] === "pr" && args[1] === "edit" && !args.includes("--help")).length;
    const second = callPublish(dir, gh.script);
    assert.equal(second.status, "already-published");
    const after = JSON.parse(readFileSync(gh.state, "utf8"));
    const editCallsAfter = after.calls.filter((args) => args[0] === "pr" && args[1] === "edit" && !args.includes("--help")).length;
    assert.equal(editCallsAfter, editCalls);
    assert.equal((after.body.match(/## Visual Evidence/g) || []).length, 1);
  });
});

test("A candidate mismatch refuses to publish", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir);
    addVisualPair(dir, manifest);
    manifest.candidate = OTHER;
    markReviewed(manifest, {});
    writeManifest(dir, manifest);
    const gh = fakeGh(dir);
    assert.throws(() => callPublish(dir, gh.script), /PR head/);
    const state = JSON.parse(readFileSync(gh.state, "utf8"));
    assert.equal(state.calls.filter((args) => args[1] === "edit" && !args.includes("--help")).length, 0);
  });
});

test("A completely failed upload restores the previous body and fabricates no URL", () => {
  withDir((dir) => {
    process.env.FAKE_GH_FAIL = "before.png,after.png";
    try {
      const manifest = manifestFor(dir);
      addVisualPair(dir, manifest);
      manifest.candidate = CANDIDATE;
      markReviewed(manifest, {});
      writeManifest(dir, manifest);
      const gh = fakeGh(dir);
      assert.throws(() => callPublish(dir, gh.script), /previous PR body was restored/);
      const state = JSON.parse(readFileSync(gh.state, "utf8"));
      assert.equal(state.body, "Existing description.\n");
      assert.doesNotMatch(state.body, /user-attachments/);
    } finally {
      delete process.env.FAKE_GH_FAIL;
    }
  });
});

test("An unrelated attachment URL does not make a failed upload look successful", () => {
  withDir((dir) => {
    process.env.FAKE_GH_FAIL = "before.png,after.png";
    try {
      const manifest = manifestFor(dir);
      addVisualPair(dir, manifest);
      manifest.candidate = CANDIDATE;
      markReviewed(manifest, {});
      writeManifest(dir, manifest);
      const gh = fakeGh(dir);
      const original = "Existing description.\n\n![Before](https://github.com/user-attachments/assets/unrelated)\n";
      const state = JSON.parse(readFileSync(gh.state, "utf8"));
      state.body = original;
      writeFileSync(gh.state, JSON.stringify(state));
      assert.throws(() => callPublish(dir, gh.script), /previous PR body was restored/);
      assert.equal(JSON.parse(readFileSync(gh.state, "utf8")).body, original);
    } finally {
      delete process.env.FAKE_GH_FAIL;
    }
  });
});

test("A partial upload discloses the failure and publishes only real URLs", () => {  withDir((dir) => {
    process.env.FAKE_GH_FAIL = "after.png";
    try {
      const manifest = manifestFor(dir);
      addVisualPair(dir, manifest);
      manifest.candidate = CANDIDATE;
      markReviewed(manifest, {});
      writeManifest(dir, manifest);
      const gh = fakeGh(dir);
      const result = callPublish(dir, gh.script);
      assert.equal(result.status, "partial");
      assert.deepEqual(result.failed, ["After"]);
      const state = JSON.parse(readFileSync(gh.state, "utf8"));
      assert.match(state.body, /Attachment upload failed for: After/);
      assert.equal((state.body.match(/https:\/\/github\.com\/user-attachments\/assets\//g) || []).length, 1);
      assert.doesNotMatch(state.body, /!\[After\]\(\.\/artifacts\/after\.png\)/);
    } finally {
      delete process.env.FAKE_GH_FAIL;
    }
  });
});

test("An unsupported gh falls back to text-only and states the limitation", () => {
  withDir((dir) => {
    const manifest = manifestFor(dir);
    addVisualPair(dir, manifest);
    noteVerification(manifest, { label: "Regression suite", result: "PASS" });
    manifest.candidate = CANDIDATE;
    markReviewed(manifest, {});
    writeManifest(dir, manifest);
    const gh = fakeGh(dir, { version: "2.96.0", attachHelp: false });
    assert.throws(() => callPublish(dir, gh.script), /2\.99/);
    const result = callPublish(dir, gh.script, { textOnly: true });
    assert.equal(result.status, "published-text-only");
    const state = JSON.parse(readFileSync(gh.state, "utf8"));
    assert.match(state.body, /Evidence limitation/);
    assert.match(state.body, /Regression suite: PASS/);
    assert.doesNotMatch(state.body, /\.\/artifacts\//);
    assert.doesNotMatch(state.body, /user-attachments/);
  });
});

test("PES preserves the visual-evidence skill across upstream synchronization", () => {
  const required = [
    "plugins/pes/skills/pr-visual-evidence/SKILL.md",
    "plugins/pes/skills/pr-visual-evidence/references/playwright-capture.md",
    "plugins/pes/skills/pr-visual-evidence/scripts/evidence.mjs",
    "plugins/pes/skills/pr-visual-evidence/scripts/evidence.test.mjs",
  ];
  for (const rel of required) {
    assert.ok(PRESERVED_FILES.includes(rel), `${rel} is not in PRESERVED_FILES`);
    assert.ok(existsSync(join(ROOT, rel)), `${rel} is missing from the checkout`);
  }
});
