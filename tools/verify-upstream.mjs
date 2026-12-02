#!/usr/bin/env node
// Genuine pinned upstream verification.
//
// The offline fixtures under tools/fixtures hold curated excerpts with a
// hand-written .git/HEAD, so they prove the transform's text handling but not
// that the extracted text matches a real upstream commit. This script does the
// second half: it fetches both repositories from their pinned URLs, checks the
// exact commits out in disposable directories, verifies the objects exist and
// the trees are clean, regenerates the distribution twice, runs the
// distribution validator on the result, and diffs the managed output against
// the committed tree.
//
// It needs the network, so it runs in CI rather than in the offline suite:
//   node tools/verify-upstream.mjs [--keep]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";

import { MANAGED_PATHS, syncPes } from "./sync-upstream.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const KEEP = process.argv.includes("--keep");
const SKIP = new Set([".git", "node_modules", ".DS_Store", ".pes-backups"]);

const git = (dir, args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function pinned() {
  const lock = readFileSync(join(ROOT, "upstream.lock.yaml"), "utf8");
  const section = (name) => {
    const block = lock.split(`${name}:`)[1];
    if (!block) throw new Error(`upstream.lock.yaml has no ${name}`);
    const commit = block.match(/^\s+commit:\s*([0-9a-f]{40})/m)?.[1];
    const repo = block.match(/^\s+repo:\s*(\S+)/m)?.[1];
    if (!commit || !repo) throw new Error(`upstream.lock.yaml has no repo/commit for ${name}`);
    return { commit, repo };
  };
  return { primary: section("primary_port"), complementary: section("complementary_skills") };
}

function checkout({ repo, commit }, name, dir) {
  mkdirSync(dir, { recursive: true });
  git(dir, ["init", "-q", "--template="]);
  git(dir, ["remote", "add", "origin", repo]);
  git(dir, ["fetch", "-q", "--depth", "1", "--no-tags", "origin", commit]);
  git(dir, ["checkout", "-q", "--detach", "FETCH_HEAD"]);
  // The commit object, not just a checkout that claims to be it.
  git(dir, ["cat-file", "-e", `${commit}^{commit}`]);
  const head = git(dir, ["rev-parse", "HEAD"]);
  if (head !== commit) throw new Error(`${name}: checked out ${head}, expected ${commit}`);
  const dirty = git(dir, ["status", "--porcelain"]);
  if (dirty) throw new Error(`${name}: working tree is not clean:\n${dirty}`);
  return { name, repo, commit, dir, short: git(dir, ["rev-parse", "--short", "HEAD"]) };
}

const copyRepo = (dst) => cpSync(ROOT, dst, { recursive: true, filter: (src) => !src.split(sep).some((part) => SKIP.has(part)) });

function walk(dir, prefix, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, rel, out);
    else if (entry.isFile()) out.set(rel, { kind: "file", hash: sha256(readFileSync(full)), mode: statSync(full).mode & 0o777 });
    else if (entry.isSymbolicLink()) out.set(rel, { kind: "symlink", target: readlinkSync(full) });
  }
}

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// Every managed path in `root`, as `rel -> { kind, hash, mode }`.
function managedTree(root) {
  const out = new Map();
  for (const rel of MANAGED_PATHS) {
    const full = join(root, rel);
    const stat = lstatSync(full, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isDirectory()) walk(full, rel, out);
    else if (stat.isFile()) out.set(rel, { kind: "file", hash: sha256(readFileSync(full)), mode: stat.mode & 0o777 });
  }
  return out;
}

function diffTrees(expected, actual) {
  const differences = [];
  for (const [rel, entry] of expected) {
    const other = actual.get(rel);
    if (!other) differences.push({ rel, change: "missing" });
    else if (entry.kind !== other.kind || entry.hash !== other.hash || entry.target !== other.target || entry.mode !== other.mode) {
      differences.push({ rel, change: "changed" });
    }
  }
  for (const rel of actual.keys()) if (!expected.has(rel)) differences.push({ rel, change: "unexpected" });
  return differences.sort((a, b) => a.rel.localeCompare(b.rel));
}

const failures = [];
const notes = [];
const temp = mkdtempSync(join(tmpdir(), "pes-upstream-"));

try {
  const pins = pinned();
  const upstream = checkout(pins.primary, "t3-pstack", join(temp, "t3-pstack"));
  const tstack = checkout(pins.complementary, "tstack", join(temp, "tstack"));
  notes.push(`fetched ${upstream.name}@${upstream.short} from ${upstream.repo} (clean)`);
  notes.push(`fetched ${tstack.name}@${tstack.short} from ${tstack.repo} (clean)`);

  const first = join(temp, "regen-a");
  const second = join(temp, "regen-b");
  for (const root of [first, second]) {
    copyRepo(root);
    const result = syncPes({ root, primary: upstream.dir, tstack: tstack.dir });
    notes.push(`regenerated PES ${result.version} in ${root === first ? "regen-a" : "regen-b"} from t3-pstack@${result.t3Sha.slice(0, 8)} + tstack@${result.tstackSha.slice(0, 8)}`);
  }

  const validate = (root) =>
    execFileSync(process.execPath, [join(root, "tools", "validate-pes.mjs")], { cwd: root, encoding: "utf8" }).trim();
  notes.push(`validator on regenerated output: ${validate(first)}`);

  const deterministic = diffTrees(managedTree(first), managedTree(second));
  if (deterministic.length) {
    failures.push(`${deterministic.length} managed path(s) differ between two regenerations: ${deterministic.map((d) => `${d.rel} (${d.change})`).join(", ")}`);
  } else {
    notes.push("two independent regenerations produced byte-identical managed output");
  }

  const drift = diffTrees(managedTree(ROOT), managedTree(first));
  if (drift.length) {
    failures.push(
      `${drift.length} committed managed path(s) differ from regeneration from the pinned upstream:\n${drift
        .map((d) => `    ${d.change.padEnd(10)} ${d.rel}`)
        .join("\n")}\n  Review the upstream change, update tools/sync-upstream.mjs and the preserved files, then rerun.`,
    );
  } else {
    notes.push("regenerated managed output matches the committed tree");
  }
} finally {
  if (KEEP) console.error(`kept disposable checkouts in ${temp}`);
  else rmSync(temp, { recursive: true, force: true });
}

for (const note of notes) console.log(`- ${note}`);
if (failures.length) {
  console.error(`\nUpstream verification FAILED:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log("\nUpstream verification PASSED: pinned commits fetched, regeneration deterministic, committed output reproduced.");
process.exit(0);
