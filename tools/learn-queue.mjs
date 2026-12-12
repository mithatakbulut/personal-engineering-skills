#!/usr/bin/env node
// Proposal queue for continuous workflow learning. Append/list/decide only —
// this tool never edits instructions or skills; a human applies accepted
// proposals in a normal reviewed change and records the commit here.
//
// Usage:
//   node tools/learn-queue.mjs add --queue <file> --title "..." --target "pes-mode/SKILL.md §Triggers"
//     --change "..." --evidence "tid:2026-12-01:snippet" [--evidence ...]
//     --confidence high|medium|low --frequency "3/120 new threads" --denominator "120 new threads"
//     --overlap "none" --benefit "..." --metric "..."
//   node tools/learn-queue.mjs list --queue <file> [--status proposed]
//   node tools/learn-queue.mjs evaluate --queue <file> --id <id> --result "..."   (append evaluation, status unchanged)
//   node tools/learn-queue.mjs set-status --queue <file> --id <id>
//     --status accepted|rejected|deferred|superseded [--commit <sha>] [--eval "..."] [--superseded-by <id>]
//
// The duplicate guard is lexical (exact normalized title|target, or >=0.8 title-token similarity on the same target), not semantic: a human decides borderline repeats; the guard stops accidental re-asks, it is not a trust boundary. Evidence ids are operator-supplied thread refs; existence is not verified against a thread store.
//
// A proposal whose normalized title+target matches a rejected entry is refused
// unless --new-evidence carries at least one thread id not in the rejected
// entry's evidence (meaningful new evidence, not a re-ask).

import { existsSync, readFileSync, appendFileSync, writeFileSync, renameSync, statSync, unlinkSync } from "node:fs";

export function acquireLock(path) {
  const lock = path + ".lock";
  try {
    writeFileSync(lock, `${process.pid}\n${new Date().toISOString()}\n`, { flag: "wx", mode: 0o600 });
  } catch (e) {
    if (e.code === "EEXIST") {
      const ageMs = Date.now() - statSync(lock).mtimeMs;
      if (ageMs < 10 * 60 * 1000) throw new Error(`queue locked by another run (${lock}, ${Math.round(ageMs / 1000)}s old); refusing concurrent write`);
      unlinkSync(lock); // stale lock from a crashed run
      return acquireLock(path);
    }
    throw e;
  }
  return () => { try { unlinkSync(lock); } catch {} };
}
import { createHash } from "node:crypto";

export const STATUSES = ["proposed", "accepted", "rejected", "deferred", "superseded"];
const norm = s => String(s || "").toLowerCase().replace(/\W+/g, " ").trim();

export function readQueue(path) {
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
  const out = [];
  lines.forEach((l, i) => {
    try { out.push(JSON.parse(l)); }
    catch (e) {
      if (i === lines.length - 1) return; // tolerate one partially-appended final line
      throw new Error(`queue line ${i + 1} is corrupt: ${e.message}`);
    }
  });
  return out;
}

const titleTokens = s => new Set(norm(s).split(" ").filter(w => w.length > 2));
export function similarTitle(a, b) {
  const A = titleTokens(a), B = titleTokens(b);
  if (!A.size || !B.size) return false;
  const inter = [...A].filter(w => B.has(w)).length;
  return inter / new Set([...A, ...B]).size >= 0.8;
}

export function validateProposal(p) {
  const required = ["title", "target", "change", "confidence", "frequency", "denominator", "overlap", "benefit", "metric"];
  for (const k of required) if (typeof p[k] !== "string" || !p[k].trim()) throw new Error(`missing required field: ${k}`);
  if (!Array.isArray(p.evidence) || p.evidence.length === 0) throw new Error("evidence required (at least one thread ref)");
  if (!["high", "medium", "low"].includes(p.confidence)) throw new Error("confidence must be high|medium|low");
  return p;
}

export function evaluateProposal(path, id, text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("evaluation text required");
  const entries = readQueue(path);
  const e = entries.find(x => x.id === id);
  if (!e) throw new Error(`proposal not found: ${id}`);
  e.evaluation_results.push({ at: new Date().toISOString(), text: text.trim() });
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2, 10)}.tmp`;
  writeFileSync(tmp, entries.map(x => JSON.stringify(x)).join("\n") + "\n", { mode: 0o600 });
  renameSync(tmp, path);
  return e; // status intentionally unchanged
}

export function addProposal(path, p, { newEvidence = [] } = {}) {
  validateProposal(p);
  const entries = readQueue(path);
  const key = norm(p.title) + "|" + norm(p.target);
  const sameTarget = e => norm(e.target) === norm(p.target);
  const rejected = entries.filter(e => e.status === "rejected" && (norm(e.title) + "|" + norm(e.target) === key || (sameTarget(e) && similarTitle(e.title, p.title))));
  if (rejected.length) {
    const known = new Set(rejected.flatMap(e => (e.evidence || []).map(x => String(x).split(":")[0])));
    const fresh = newEvidence.map(id => String(id).split(":")[0]).filter(id => !known.has(id));
    const inEvidence = fresh.filter(id => (p.evidence || []).some(ev => String(ev).split(":")[0] === id));
    if (!inEvidence.length) throw new Error(`duplicate of rejected proposal(s) ${rejected.map(e => e.id).join(", ")}; pass --new-evidence <threadId> present in this proposal's evidence with a thread id not already cited`);
  }
  const id = "p-" + createHash("sha256").update(key + "|" + (p.evidence[0] || "") + "|" + entries.length).digest("hex").slice(0, 10);
  const entry = {
    id, ...p, status: "proposed", created_at: new Date().toISOString(),
    implementation_commit: null, evaluation_results: [],
    ...(newEvidence.length ? { new_evidence_thread_ids: newEvidence } : {}),
  };
  appendFileSync(path, JSON.stringify(entry) + "\n", { mode: 0o600 });
  return entry;
}

const TRANSITIONS = {
  proposed: ["accepted", "rejected", "deferred", "superseded"],
  deferred: ["accepted", "rejected", "superseded"],
  accepted: ["superseded"],
  rejected: ["superseded"],
  superseded: [],
};

export function setStatus(path, id, status, { commit = null, evalText = null, supersededBy = null } = {}) {
  if (!STATUSES.includes(status) || status === "proposed") throw new Error("status must be accepted|rejected|deferred|superseded");
  const entries = readQueue(path);
  const i = entries.findIndex(e => e.id === id);
  if (i < 0) throw new Error(`proposal not found: ${id}`);
  const e = entries[i];
  if (!TRANSITIONS[e.status]?.includes(status)) throw new Error(`invalid transition ${e.status} -> ${status} for ${id}`);
  if (status === "accepted" && !commit && !e.implementation_commit) throw new Error("accepted requires --commit <implementation-sha>");
  if (commit && !/^[0-9a-f]{7,40}$/i.test(commit)) throw new Error("--commit must be a 7-40 char hex SHA");
  if (status === "superseded" && !supersededBy) throw new Error("superseded requires --superseded-by <proposal-id>");
  if (supersededBy && !entries.some(x => x.id === supersededBy)) throw new Error(`superseded-by proposal not found: ${supersededBy}`);
  e.status = status;
  if (commit) e.implementation_commit = commit;
  if (supersededBy) e.superseded_by = supersededBy;
  if (status === "accepted" && !e.implementation_commit && !commit) { /* commit may follow; recorded later via --eval/--commit */ }
  if (evalText) e.evaluation_results.push({ at: new Date().toISOString(), text: evalText });
  e.decided_at = new Date().toISOString();
  // rewrite whole queue atomically (small operator-owned file)
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2, 10)}.tmp`;
  writeFileSync(tmp, entries.map(x => JSON.stringify(x)).join("\n") + "\n", { mode: 0o600 });
  renameSync(tmp, path);
  return e;
}

function args() {
  const out = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith("--")) {
      const k = a[i].slice(2);
      const v = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true;
      (out[k] ??= []).push(v);
    }
  }
  return out;
}
const last = (o, k, d = null) => (o[k] ? o[k][o[k].length - 1] : d);

const isMain = process.argv[1]?.endsWith("learn-queue.mjs");
if (isMain) {
  try {
    const a = args(); const cmd = process.argv[2]; const queue = last(a, "queue");
    if (!queue) throw new Error("--queue <file> required");
    if (cmd === "add") {
      const releaseAdd = acquireLock(queue);
      let e;
      try { e = addProposal(queue, {
        title: last(a, "title"), target: last(a, "target"), change: last(a, "change"),
        evidence: a.evidence || [], confidence: last(a, "confidence"),
        frequency: last(a, "frequency"), denominator: last(a, "denominator"),
        overlap: last(a, "overlap"), benefit: last(a, "benefit"), metric: last(a, "metric"),
      }, { newEvidence: a["new-evidence"] || [] }); } finally { releaseAdd(); }
      console.log(JSON.stringify({ added: e.id, status: e.status }));
    } else if (cmd === "list") {
      const st = last(a, "status");
      console.log(JSON.stringify(readQueue(queue).filter(e => !st || e.status === st), null, 1));
    } else if (cmd === "evaluate") {
      const release = acquireLock(queue);
      try {
        const e = evaluateProposal(queue, last(a, "id"), last(a, "result") || last(a, "eval"));
        console.log(JSON.stringify({ id: e.id, status: e.status, evaluations: e.evaluation_results.length }));
      } finally { release(); }
    } else if (cmd === "set-status") {
      const release = acquireLock(queue);
      try {
        const e = setStatus(queue, last(a, "id"), last(a, "status"), { commit: last(a, "commit"), evalText: last(a, "eval"), supersededBy: last(a, "superseded-by") });
        console.log(JSON.stringify({ id: e.id, status: e.status }));
      } finally { release(); }
    } else throw new Error("commands: add | list | set-status | evaluate");
  } catch (e) { console.error("learn-queue: " + e.message); process.exit(2); }
}
