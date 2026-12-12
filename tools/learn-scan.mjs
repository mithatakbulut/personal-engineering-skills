#!/usr/bin/env node
// Incremental, local extraction of new/changed T3 threads for workflow learning.
// Extraction is LOCAL (read-only SQLite -> sanitized digest files on disk).
// Inference is NOT local: digests are later read by a model inside a T3 session
// on providers the operator authorized in the learning config. This script
// never calls a model and never sends data anywhere.
//
// Cursor: stable composite (updated_at, thread_id), oldest-first. The cursor
// advances only after a whole batch is written, via atomic state rename, so a
// crash mid-batch replays the same window idempotently (digest files are
// content-addressed and skipped when unchanged). The cursor never advances
// past an unprocessed thread.
//
// Usage:
//   node tools/learn-scan.mjs --config ~/.config/pes/learning.json \
//     [--db ~/.t3/userdata/statev2.sqlite] [--state <file>] [--out <dir>] [--limit 50]
//
// Config (required, explicit authorization):
//   {"allowedProjects": ["attest", "tandem"],
//    "inferenceProviders": ["opencode", "codex"],
//    "inferenceNote": "remote model inference inside the operator's T3 session"}
// Refuses to run without a config naming at least one project scope.

import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, statSync, unlinkSync } from "node:fs";

export function acquireStateLock(statePath) {
  const lock = statePath + ".lock";
  try {
    writeFileSync(lock, `${process.pid}\n${new Date().toISOString()}\n`, { flag: "wx", mode: 0o600 });
  } catch (e) {
    if (e.code === "EEXIST") {
      const ageMs = Date.now() - statSync(lock).mtimeMs;
      if (ageMs < 10 * 60 * 1000) throw new Error(`learning state locked by another run (${lock}); refusing concurrent scan`);
      unlinkSync(lock);
      return acquireStateLock(statePath);
    }
    throw e;
  }
  return () => { try { unlinkSync(lock); } catch {} };
}

export function checkProvider(config, provider) {
  if (!provider || typeof provider !== "string" || !provider.trim()) return { ok: false, reason: "provider not established (fail closed)" };
  if (!config.inferenceProviders?.includes(provider)) return { ok: false, reason: `provider ${provider} not in authorized inferenceProviders` };
  return { ok: true, reason: `provider ${provider} authorized` };
}
import { homedir } from "node:os";
import { join } from "node:path";

export const SECRET_PATTERNS = [
  ["sentry-dsn", /sentry[_]key=[^&\s]+/gi],
  ["handoff-code", /sntryh_[A-Za-z0-9_-]+/g],
  ["github-token", /gh[pousr]_[A-Za-z0-9]{8,}/g],
  ["openai-key", /sk-[A-Za-z0-9_-]{8,}/g],
  ["sentry-dsn-url", /https:\/\/[0-9a-f]{32}@[^\s/]+/gi],
  ["github-fine-grained", /github_pat_[A-Za-z0-9_]{8,}/g],
  ["aws-access-key", /AKIA[0-9A-Z]{16}/g],
  ["slack-token", /xox[baprs]-[A-Za-z0-9-]{8,}/g],
  ["jwt", /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g],
  ["named-secret-param", /\b(?:api[_-]?key|password|passwd|secret|token)\s*[:=]\s*\S+/gi],
  ["bearer", /Bearer\s+\S+/g],
  ["url-cred", /[a-z][a-z0-9+.-]*:\/\/[^/\s:]+:[^@\s]+@/gi],
  ["private-key", /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----|-----BEGIN [A-Z ]*PRIVATE KEY-----[^\n]*/g],
];

export function redact(text) {
  let hits = 0;
  let out = String(text ?? "");
  for (const [, rx] of SECRET_PATTERNS) {
    out = out.replace(rx, () => { hits++; return "[REDACTED]"; });
  }
  out = out.replace(/\/Users\/[^\s/]+/g, "~/");
  return { text: out, hits };
}

const INJECTED = [
  /^# AGENTS\.md/, /^<codex_internal_context/, /^<skill>/,
  /^Continue this Verity plan\./, /^<send_user_message/, /^\[Assistant quote\]/,
];
export function isInjected(text) {
  const s = String(text ?? "").trim();
  return INJECTED.some(rx => rx.test(s)) || s.slice(0, 120).includes("# AGENTS.md instructions");
}

function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

export function loadConfig(path) {
  if (!existsSync(path)) throw new Error(`learning config not found: ${path} (explicit authorization required; see header)`);
  const cfg = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(cfg.allowedProjects) || cfg.allowedProjects.length === 0)
    throw new Error("config.allowedProjects must name at least one project scope (or \"*\" explicitly)");
  if (!Array.isArray(cfg.inferenceProviders) || cfg.inferenceProviders.length === 0)
    throw new Error("config.inferenceProviders must name authorized providers for later model inference");
  return cfg;
}

export function atomicWrite(path, content) {
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2, 10)}.tmp`;
  writeFileSync(tmp, content, { mode: 0o600 });
  renameSync(tmp, path);
}

export function markMined(statePath, digestFile) {
  mkdirSync(join(statePath, ".."), { recursive: true, mode: 0o700 });
  const release = acquireStateLock(statePath);
  try {
    const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
    state.mined_digests = [...new Set([...(state.mined_digests || []), digestFile])];
    atomicWrite(statePath, JSON.stringify(state, null, 1) + "\n");
    return state.mined_digests.length;
  } finally { release(); }
}

export function scan({ dbPath, statePath, outDir, limit = 50, config }) {
  if (!Number.isInteger(limit) || limit < 1) limit = 50;
  mkdirSync(outDir, { recursive: true, mode: 0o700 });
  mkdirSync(join(statePath, ".."), { recursive: true, mode: 0o700 });
  const release = acquireStateLock(statePath);
  let state = { cursor_updated_at: null, cursor_thread_id: null, runs: 0 };
  if (existsSync(statePath)) state = { ...state, ...JSON.parse(readFileSync(statePath, "utf8")) };
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const scope = config.allowedProjects.includes("*") ? null : new Set(config.allowedProjects);
    const scopeFilter = scope ? `AND p.title IN (${[...scope].map(() => "?").join(",")})` : "";
    const stmt = db.prepare(`
      SELECT t.thread_id, t.title, t.default_provider, t.updated_at, t.payload_json, p.title AS project
      FROM orchestration_v2_projection_threads t
      JOIN projection_projects p ON p.project_id = t.project_id
      WHERE t.deleted_at IS NULL AND p.deleted_at IS NULL
        AND COALESCE(CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.lineage.relationshipToParent') END, 'root') != 'subagent'
        ${scopeFilter}
        AND (? IS NULL OR t.updated_at > ? OR (t.updated_at = ? AND t.thread_id > ?))
      ORDER BY t.updated_at ASC, t.thread_id ASC
      LIMIT ?
    `);
    const rows = stmt.all(...(scope ? [...scope] : []), state.cursor_updated_at, state.cursor_updated_at, state.cursor_updated_at, state.cursor_thread_id, limit * 4);

    const msgStmt = db.prepare(`
      SELECT role, created_at, payload_json FROM orchestration_v2_projection_messages
      WHERE thread_id = ? ORDER BY created_at ASC, message_id ASC
    `);
    const runStmt = db.prepare(`SELECT status FROM orchestration_v2_projection_runs WHERE thread_id = ?`);
    const ACTIVE = new Set(["queued", "preparing", "starting", "running", "waiting"]);
    const TERMINAL = new Set(["completed", "failed", "interrupted", "cancelled"]);

    let processed = 0, skipped = 0, redactions = 0, last = null, deferred = null;
    const quarantine = [];
    for (const row of rows) {
      if (processed + skipped >= limit) break;
      let payload;
      try { payload = JSON.parse(row.payload_json || "{}"); }
      catch (e) { quarantine.push({ thread_id: row.thread_id, error: String(e.message).slice(0, 120) }); last = row; continue; }
      if (payload.lineage?.relationshipToParent === "subagent" || payload.delegatedFrom) { last = row; continue; }
      if (payload.guestShare) { last = row; continue; } // shared/private thread: permanently excluded, consumed deterministically
      const runStatuses = runStmt.all(row.thread_id).map(r => r.status);
      if (runStatuses.some(s => !TERMINAL.has(s))) { deferred = { thread_id: row.thread_id, statuses: runStatuses }; break; } // unfinished (active or unknown status): defer WITHOUT consuming; cursor stops before this thread
      const human = [], assistant = [];
      for (const m of msgStmt.all(row.thread_id)) {
        let p;
        try { p = JSON.parse(m.payload_json || "{}"); } catch { continue; }
        const text = p.text || "";
        if (m.role === "user" && (p.createdBy || "user") === "user"
            && !p.delegatedCompletion && !p.notification && !p.scheduledTaskId && !isInjected(text)) {
          const r = redact(text); redactions += r.hits;
          human.push({ at: m.created_at, text: r.text.slice(0, 2000) });
        } else if (m.role === "assistant" && text.trim()) {
          const r = redact(text); redactions += r.hits;
          assistant.push({ at: m.created_at, text: r.text.slice(0, 1200) });
        }
      }
      if (human.length === 0) { last = row; continue; }
      const digest = {
        _extraction: "local-readonly-sqlite",
        _inference: "remote-model-inside-operator-T3-session (not local)",
        _authorized_inference_providers: config.inferenceProviders,
        thread_id: row.thread_id, project: redact(row.project).text, title: redact(row.title).text.slice(0, 200),
        provider: redact(row.default_provider).text, updated_at: row.updated_at,
        model: redact(payload.modelSelection?.model ?? "").text || null,
        human_messages: human,
        assistant_tail: assistant.slice(-2),
        has_pull_request: Boolean((payload.pullRequests || []).length || payload.branchPullRequest),
      };
      const hash = createHash("sha256").update(JSON.stringify(digest)).digest("hex").slice(0, 16);
      const file = join(outDir, `${row.thread_id.replace(/[^A-Za-z0-9_-]/g, "_")}-${hash}.json`);
      if (existsSync(file)) skipped++;
      else { atomicWrite(file, JSON.stringify(digest, null, 1) + "\n"); processed++; }
      last = row;
    }

    // Advance only to the last row we fully handled in this batch (including
    // ineligible rows we examined and skipped deterministically). Rows beyond
    // `limit` processed digests are NOT consumed: stop cursor at last handled.
    let newState = state;
    if (last) {
      newState = { ...state, cursor_updated_at: last.updated_at, cursor_thread_id: last.thread_id, runs: (state.runs || 0) + 1, last_run_at: new Date().toISOString(), redactions: (state.redactions || 0) + redactions, quarantine: [...(state.quarantine || []), ...quarantine] };
      atomicWrite(statePath, JSON.stringify(newState, null, 1) + "\n");
    }
    return { processed, skipped_existing: skipped, redactions, quarantined: quarantine.length, deferred, cursor: newState.cursor_updated_at ? { updated_at: newState.cursor_updated_at, thread_id: newState.cursor_thread_id } : null };
  } finally { db.close(); release(); }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (isMain) {
  try {
    if (process.argv.includes("check-provider")) {
      const configPath = arg("config", join(homedir(), ".config/pes/learning.json"));
      const config = loadConfig(configPath);
      const r = checkProvider(config, arg("provider"));
      console.log(JSON.stringify(r));
      process.exit(r.ok ? 0 : 2);
    }
    if (process.argv.includes("mark-mined")) {
      const statePath = arg("state", join(homedir(), ".config/pes/learning-state.json"));
      const file = arg("file");
      if (!file) throw new Error("--file <digest-file> required for mark-mined");
      console.log(JSON.stringify({ mined_digests_total: markMined(statePath, file) }));
      process.exit(0);
    }
    const configPath = arg("config", join(homedir(), ".config/pes/learning.json"));
    const config = loadConfig(configPath);
    const result = scan({
      dbPath: arg("db", join(homedir(), ".t3/userdata/statev2.sqlite")),
      statePath: arg("state", join(homedir(), ".config/pes/learning-state.json")),
      outDir: arg("out", join(homedir(), ".config/pes/learning-digests")),
      limit: Number(arg("limit", "50")),
      config,
    });
    console.log(JSON.stringify(result, null, 1));
  } catch (e) {
    console.error("learn-scan: " + e.message);
    process.exit(2);
  }
}
