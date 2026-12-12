import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { redact, isInjected, scan, loadConfig, checkProvider, acquireStateLock } from "./learn-scan.mjs";
import { addProposal, readQueue, setStatus, evaluateProposal } from "./learn-queue.mjs";
import { scanText, scanPath } from "./scan-secrets.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "pes-learn-"));

function fixtureDb(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE projection_projects (project_id TEXT PRIMARY KEY, title TEXT, workspace_root TEXT, scripts_json TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT PRIMARY KEY, project_id TEXT, title TEXT, default_provider TEXT, runtime_mode TEXT, interaction_mode TEXT, active_provider_thread_id TEXT, created_at TEXT, updated_at TEXT, archived_at TEXT, deleted_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_messages (message_id TEXT PRIMARY KEY, thread_id TEXT, run_id TEXT, node_id TEXT, role TEXT, streaming INT, created_at TEXT, updated_at TEXT, payload_json TEXT, search_text TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT PRIMARY KEY, thread_id TEXT, ordinal INT, provider TEXT, status TEXT, requested_at TEXT, completed_at TEXT, payload_json TEXT, provider_instance_id TEXT);
  `);
  db.prepare("INSERT INTO projection_projects VALUES ('p1','attest','/tmp/x','[]','2026-01-01','2026-01-01',NULL)").run();
  const payload = (tid, human) => JSON.stringify({
    title: "t", lineage: {}, modelSelection: { model: "m1" },
  });
  let i = 0;
  const mk = (tid, updated, humanText, runStatus = "completed") => {
    db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES (?,?,?,?,?,?,?,?,?)")
      .run("r-" + tid, tid, 1, "opencode", runStatus, updated, updated, "{}", "opencode");
    db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(tid, "p1", "Thread " + tid, "opencode", "full-access", "default", null, updated, updated, null, null, payload(tid));
    db.prepare("INSERT INTO orchestration_v2_projection_messages VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("m" + (++i), tid, null, null, "user", 0, updated, updated,
        JSON.stringify({ createdBy: "user", text: humanText }), null);
    db.prepare("INSERT INTO orchestration_v2_projection_messages VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run("m" + (++i), tid, null, null, "assistant", 0, updated, updated,
        JSON.stringify({ createdBy: "agent", text: "done " + "sk-" + "abcdefgh12345678" }), null);
  };
  mk("t-b", "2026-12-01T10:00:00Z", "second arrived, processed later");
  mk("t-a", "2026-12-01T10:00:00Z", "first by thread id at same ts");
  mk("t-c", "2026-12-02T10:00:00Z", "# AGENTS.md instructions injected should be skipped");
  mk("t-d-active", "2026-12-03T10:00:00Z", "still running, must defer unconsumed", "running");
  db.close();
}

test("redact strips secret shapes and reports counts", () => {
  const r = redact("key " + "sk-" + "abcdefgh12345678" + " and sentry" + "_key=" + "abc123XYZ end");
  assert.equal(r.hits, 2);
  assert.ok(!r.text.includes("sk-abcdefgh"));
  assert.ok(!r.text.includes("abc123XYZ"));
});

test("isInjected catches template prefixes", () => {
  assert.equal(isInjected("# AGENTS.md instructions for x"), true);
  assert.equal(isInjected("Continue this Verity plan. Work only..."), true);
  assert.equal(isInjected("fix the login bug please"), false);
});

test("scan refuses without project scope authorization", () => {
  const d = tmp();
  assert.throws(() => loadConfig(join(d, "nope.json")), /authorization/);
  const bad = join(d, "cfg.json"); writeFileSync(bad, JSON.stringify({ allowedProjects: [], inferenceProviders: ["opencode"] }));
  assert.throws(() => loadConfig(bad), /allowedProjects/);
});

test("scan is oldest-first, composite-cursor, idempotent, crash-safe cursor", () => {
  const d = tmp();
  const dbPath = join(d, "s.sqlite"); fixtureDb(dbPath);
  const cfg = { allowedProjects: ["attest"], inferenceProviders: ["opencode"] };
  const statePath = join(d, "state.json"), outDir = join(d, "digests");

  const r1 = scan({ dbPath, statePath, outDir, limit: 1, config: cfg });
  assert.equal(r1.processed, 1);
  assert.equal(r1.cursor.thread_id, "t-a"); // same updated_at -> thread_id order
  const files1 = readdirSync(outDir); assert.equal(files1.length, 1);
  const digest = JSON.parse(readFileSync(join(outDir, files1[0]), "utf8"));
  assert.equal(digest._extraction, "local-readonly-sqlite");
  assert.match(digest._inference, /not local/);
  assert.ok(!JSON.stringify(digest).includes("sk-abcdefgh"), "assistant secret redacted");

  // Re-run same window: cursor already past t-a; nothing reprocessed.
  const r2 = scan({ dbPath, statePath, outDir, limit: 1, config: cfg });
  assert.equal(r2.cursor.thread_id, "t-b");

  // Drain rest: injected-only thread produces no digest but cursor still advances past it.
  const r3 = scan({ dbPath, statePath, outDir, limit: 10, config: cfg });
  // active thread t-d-active defers WITHOUT consuming: cursor stops before it
  assert.equal(r3.cursor.thread_id, "t-c");
  assert.equal(r3.deferred?.thread_id, "t-d-active");
  assert.equal(readdirSync(outDir).length, 2);
  assert.ok(!readdirSync(outDir).some(f => f.includes("t-d-active")));

  // Fresh state, full drain in one batch: identical digests (idempotent by hash name).
  const state2 = join(d, "state2.json"), out2 = join(d, "digests2");
  scan({ dbPath, statePath: state2, outDir: out2, limit: 10, config: cfg });
  const names1 = readdirSync(outDir).sort(), names2 = readdirSync(out2).sort();
  assert.deepEqual(names1, names2);
});

test("queue: add/list/set-status lifecycle + rejected-duplicate guard", () => {
  const q = join(tmp(), "q.jsonl");
  const base = { title: "Add sweep", target: "pes-mode triggers", change: "add sibling grep", evidence: ["t1:2026-12-01:snippet"], confidence: "high", frequency: "3/10", denominator: "10 threads", overlap: "none", benefit: "fewer reopenings", metric: "reopen count" };
  const e = addProposal(q, base);
  assert.equal(e.status, "proposed");
  assert.equal(readQueue(q).length, 1);

  assert.throws(() => addProposal(q, { ...base, confidence: "certain" }), /confidence/);

  const done = setStatus(q, e.id, "rejected", { evalText: "no evidence of benefit" });
  assert.equal(done.status, "rejected");
  assert.throws(() => addProposal(q, base), /duplicate of rejected/);
  assert.throws(() => addProposal(q, { ...base, title: "Add sweep v2" }), /duplicate of rejected/);
  assert.throws(() => addProposal(q, { ...base, evidence: ["t1:2026-12-02:x"] }, { newEvidence: ["t1:2026-12-02"] }), /duplicate of rejected/);
  const again = addProposal(q, { ...base, evidence: [...base.evidence, "t-new:2026-12-05:snippet"] }, { newEvidence: ["t-new"] });
  assert.equal(again.status, "proposed");

  const acc = setStatus(q, again.id, "accepted", { commit: "abc1234" });
  assert.equal(acc.implementation_commit, "abc1234");
  assert.throws(() => setStatus(q, again.id, "bogus"), /status must be/);
  assert.throws(() => setStatus(q, e.id, "accepted", { commit: "x" }), /invalid transition/);
});

test("scan-secrets accumulates hits across a directory", () => {
  const d = tmp();
  writeFileSync(join(d, "a.txt"), "token " + "ghp_" + "1234567890abcdef" + " here");
  writeFileSync(join(d, "b.txt"), "clean");
  assert.equal(scanPath(join(d, "a.txt")).length, 1);
  assert.equal(scanPath(d).length, 1); // directory walk must accumulate file hits
});

test("scan-secrets reports pattern names without values", () => {
  const hits = scanText("token " + "ghp_" + "1234567890abcdef" + " here");
  assert.equal(hits.length, 1);
  assert.match(hits[0], /github-token/);
  assert.ok(!hits[0].includes("ghp_1234"));
  assert.deepEqual(scanText("nothing secret here"), []);
});

test("evaluate appends without changing status, repeatedly", () => {
  const q = join(tmp(), "q.jsonl");
  const e = addProposal(q, { title: "T", target: "x", change: "y", evidence: ["t1:2026-12-01:s"], confidence: "medium", frequency: "1/1", denominator: "1", overlap: "none", benefit: "b", metric: "m" });
  const a = evaluateProposal(q, e.id, "first look: no signal yet");
  assert.equal(a.status, "proposed"); assert.equal(a.evaluation_results.length, 1);
  const b = evaluateProposal(q, e.id, "second look: improved");
  assert.equal(b.status, "proposed"); assert.equal(b.evaluation_results.length, 2);
  assert.throws(() => evaluateProposal(q, e.id, "  "), /required/);
});

test("checkProvider fails closed", () => {
  const cfg = { inferenceProviders: ["opencode"] };
  assert.equal(checkProvider(cfg, "opencode").ok, true);
  assert.equal(checkProvider(cfg, "evil").ok, false);
  assert.equal(checkProvider(cfg, null).ok, false);
  assert.equal(checkProvider(cfg, "").ok, false);
});

test("state lock refuses a concurrent scan", () => {
  const d = tmp(); const statePath = join(d, "state.json");
  const release = acquireStateLock(statePath);
  assert.throws(() => acquireStateLock(statePath), /locked/);
  release();
  const r2 = acquireStateLock(statePath); r2();
});

test("preflight runs report-only on a temp repo", () => {
  const d = tmp();
  execFileSync("git", ["init", "-q"], { cwd: d });
  const out = execFileSync("node", ["tools/preflight.mjs", d], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  assert.match(out, /Preflight/);
  assert.match(out, /branch:/);
});
