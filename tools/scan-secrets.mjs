#!/usr/bin/env node
// Deterministic secret-shape scan. Reports file:line:pattern only — never the
// matched value. Exit 1 when any hit. A seatbelt for known shapes, not a
// proof of cleanliness (unknown formats pass; review still required).
//
// Usage: node tools/scan-secrets.mjs <file-or-dir> [more paths...]
// Skips: .git, node_modules, binary files (NUL byte), files > 5 MB.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const PATTERNS = [
  ["sentry-dsn", /sentry[_]key=[^&\s"']+/],
  ["handoff-code", /sntryh_[A-Za-z0-9_-]+/],
  ["github-token", /gh[pousr]_[A-Za-z0-9]{8,}/],
  ["openai-key", /sk-[A-Za-z0-9_-]{16,}/],
  ["postgres-url-cred", /(?:postgres(?:ql)?|mysql|mongodb):\/\/[^\s/"':]+:[^\s/@"]+@/],
  ["private-key-header", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["bearer-token", /Bearer\s+[A-Za-z0-9._-]{12,}/],
];

const SKIP_DIRS = new Set([".git", "node_modules"]);

export function scanText(text, path = "<text>") {
  const hits = [];
  String(text).split("\n").forEach((line, i) => {
    for (const [name, rx] of PATTERNS) if (rx.test(line)) hits.push(`${path}:${i + 1}:${name}`);
  });
  return hits;
}

export function scanPath(path, hits = []) {
  let st;
  try { st = statSync(path); } catch { return hits; }
  if (st.isDirectory()) {
    for (const name of readdirSync(path)) {
      if (SKIP_DIRS.has(name)) continue;
      scanPath(join(path, name), hits);
    }
    return hits;
  }
  if (!st.isFile()) return hits; // FIFOs/devices/sockets: never block reading
  if (st.size > 5 * 1024 * 1024) return hits;
  let buf;
  try { buf = readFileSync(path); } catch { return hits; }
  if (buf.includes(0)) return hits; // binary
  hits.push(...scanText(buf.toString("utf8"), path));
  return hits;
}

const isMain = process.argv[1]?.endsWith("scan-secrets.mjs");
if (isMain) {
  const paths = process.argv.slice(2);
  if (!paths.length) { console.error("usage: scan-secrets.mjs <file-or-dir> [...]"); process.exit(2); }
  const hits = paths.flatMap(p => scanPath(p));
  for (const h of hits) console.log(h);
  console.log(hits.length ? `scan-secrets: ${hits.length} hit(s)` : "scan-secrets: clean");
  process.exit(hits.length ? 1 : 0);
}
