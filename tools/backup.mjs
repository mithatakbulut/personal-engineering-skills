#!/usr/bin/env node
// Private backup and exact restoration of the paths a PES update can change.
//
// `create` records every PES-managed path, including the ones that do not
// exist yet, so `restore` can tell a file the update created from a file the
// user already had. The backup copies bytes and link targets only: no provider
// credentials, session history, or unrelated provider directories. It is
// created 0700/0600 and says so in its manifest.
//
// `restore` puts back what the backup holds, removes what the failed update
// added, and leaves a file the user changed after the backup in place. It
// reports everything it skipped, so an incomplete restoration is visible
// rather than silent.
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { discoverHomes } from "./install/homes.mjs";
import { sheetPath } from "./install/sheet.mjs";
import { INSTALL_RECORD } from "./plugin.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const MANIFEST = "manifest.json";
const PAYLOAD = "payload";
const VERSION = 1;

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// The OpenCode skill links PES creates. The installer does not make them, but
// the uninstaller removes them, so a rollback has to see them too.
const OPENCODE_SKILLS = ["pes-mode", "file-pr", "leaving-pr-comments", "babysit-pr"];

const xdg = (env, home) => (env.XDG_CONFIG_HOME?.trim() ? resolve(env.XDG_CONFIG_HOME.trim()) : join(home, ".config"));

function kiroSkillLinks(dir) {
  const skills = join(dir, "skills");
  if (!existsSync(skills)) return [];
  const root = join(resolve(dir), "pes", "skills") + sep;
  return readdirSync(skills)
    .map((name) => join(skills, name))
    .filter((path) => {
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (!stat?.isSymbolicLink()) return false;
      const target = resolve(dirname(path), readlinkSync(path));
      return target === join(resolve(dir), "pes") || target.startsWith(root);
    });
}

// Every path a PES update can touch, with `tree` marking a directory PES owns
// outright. Home discovery is the installer's, so CLAUDE_CONFIG_DIR,
// CODEX_HOME, KIRO_HOME, T3CODE_HOME, and T3 instances resolve the same way.
export function pesPaths({ env, home, homes }) {
  const targets = homes ?? discoverHomes({ env, home }).homes;
  const found = new Map();
  const add = (path, tree = false) => found.set(resolve(path), { path: resolve(path), tree });
  for (const target of targets) {
    if (target.harness === "antigravity") {
      add(join(target.dir, "config", "plugins", "pes"), true);
    } else if (target.harness === "kiro") {
      add(join(target.dir, "pes"), true);
      add(join(target.dir, "hooks", "pes.json"));
      for (const link of kiroSkillLinks(target.dir)) add(link);
    } else {
      add(join(target.dir, "plugins", "cache", "pes"), true);
      add(join(target.dir, "plugins", "marketplaces", "pes"), true);
      add(join(target.dir, "pes-models.md"));
      add(join(target.dir, "plugins", "installed_plugins.json"));
      add(join(target.dir, "plugins", "known_marketplaces.json"));
    }
  }
  const skills = join(xdg(env, home), "opencode", "skills");
  for (const name of OPENCODE_SKILLS) add(join(skills, name));
  add(sheetPath(env, home));
  return [...found.values()];
}

// A stable description of one path: a missing path, a link's target, or a
// tree's files, their bytes, and their modes. Symlinks are never followed.
export function readState(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return { kind: "absent" };
  if (stat.isSymbolicLink()) return { kind: "symlink", target: readlinkSync(path) };
  if (stat.isFile()) return { kind: "file", sha256: sha256(readFileSync(path)), mode: stat.mode & 0o777 };
  if (!stat.isDirectory()) return { kind: "other" };
  const entries = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? join(prefix, entry.name) : entry.name;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        entries.push({ rel, kind: "dir", mode: lstatSync(full).mode & 0o777 });
        walk(full, rel);
      } else if (entry.isSymbolicLink()) {
        entries.push({ rel, kind: "symlink", target: readlinkSync(full) });
      } else if (entry.isFile()) {
        entries.push({ rel, kind: "file", sha256: sha256(readFileSync(full)), mode: lstatSync(full).mode & 0o777 });
      } else {
        entries.push({ rel, kind: "other" });
      }
    }
  };
  walk(path, "");
  return { kind: "dir", mode: stat.mode & 0o777, entries };
}

const sortEntries = (entries) => [...entries].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

function equalState(a, b) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "absent") return true;
  if (a.kind === "symlink") return a.target === b.target;
  if (a.kind === "file") return a.sha256 === b.sha256;
  if (a.kind !== "dir") return false;
  const left = sortEntries(a.entries ?? []);
  const right = sortEntries(b.entries ?? []);
  if (left.length !== right.length) return false;
  return left.every((entry, index) => {
    const other = right[index];
    return (
      entry.rel === other.rel &&
      entry.kind === other.kind &&
      (entry.kind === "file" ? entry.sha256 === other.sha256 : entry.kind === "symlink" ? entry.target === other.target : true)
    );
  });
}

const writePrivate = (path, data) => {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, data, { mode: 0o600 });
  chmodSync(path, 0o600);
};

function copyTree(source, payload) {
  mkdirSync(payload, { recursive: true, mode: 0o700 });
  const walk = (dir, out) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const from = join(dir, entry.name);
      const to = join(out, entry.name);
      if (entry.isDirectory()) {
        mkdirSync(to, { recursive: true, mode: 0o700 });
        walk(from, to);
      } else if (entry.isSymbolicLink()) {
        // Recorded in the manifest; the link itself is recreated on restore.
      } else if (entry.isFile()) {
        copyFileSync(from, to);
        chmodSync(to, 0o600);
      }
    }
  };
  walk(source, payload);
}

// Record every managed path, including the ones that are absent today, and
// copy the bytes of the ones that exist into a private directory.
export function createBackup({ dir, env, home, homes, paths }) {
  const targets = paths ?? pesPaths({ env, home, homes });
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  mkdirSync(join(dir, PAYLOAD), { recursive: true, mode: 0o700 });
  const entries = [];
  targets.forEach(({ path, tree }, index) => {
    const state = readState(path);
    if (state.kind === "file") {
      copyFileSync(path, join(dir, PAYLOAD, String(index)));
      chmodSync(join(dir, PAYLOAD, String(index)), 0o600);
    } else if (state.kind === "dir") {
      copyTree(path, join(dir, PAYLOAD, String(index)));
    }
    entries.push({ path, tree, state });
  });
  const manifest = { version: VERSION, createdAt: new Date().toISOString(), root: resolve(home), entries };
  writePrivate(join(dir, MANIFEST), JSON.stringify(manifest, null, 2) + "\n");
  return { dir, manifest };
}

export function loadBackup(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, MANIFEST), "utf8"));
  if (manifest.version !== VERSION || !Array.isArray(manifest.entries)) {
    throw new Error(`${join(dir, MANIFEST)} is not a backup this tool wrote`);
  }
  return manifest;
}

// A PES install record inside `path`, when there is one. Its hashes are the
// exact evidence that a file was written by the update rather than the user.
function recordFor(path) {
  const file = join(path, INSTALL_RECORD);
  if (!existsSync(file)) return undefined;
  try {
    const record = JSON.parse(readFileSync(file, "utf8"));
    return record?.installer === "pes" && record.hashes ? record : undefined;
  } catch {
    return undefined;
  }
}

const PLUGIN_MANIFESTS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".antigravity-plugin/plugin.json", ".claude-plugin/marketplace.json"];

// Whether a directory holds a PES plugin or marketplace, looking a few levels
// down because Claude Code nests its cache as `cache/pes/pes/<version>`. Never
// follows a symlink.
function hasPluginManifest(dir, depth = 2) {
  if (PLUGIN_MANIFESTS.some((rel) => existsSync(join(dir, rel)))) return true;
  if (depth <= 0) return false;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (lstatSync(full, { throwIfNoEntry: false })?.isDirectory() && hasPluginManifest(full, depth - 1)) return true;
  }
  return false;
}

// Whether a path that did not exist at backup time is PES output now. Used
// only to remove what the failed update created; anything else stays.
function looksLikePes(path, state) {
  if (state.kind === "dir") {
    if (recordFor(path)) return true;
    try {
      return hasPluginManifest(path);
    } catch {
      return false;
    }
  }
  if (state.kind === "symlink") return /[/\\](?:plugins[/\\]pes|pes[/\\](?:skills|hooks))[/\\]/.test(state.target);
  return path.endsWith(join("hooks", "pes.json")) || path.endsWith("pes-models.md");
}

function restoreFile(source, path, mode) {
  mkdirSync(dirname(path), { recursive: true });
  rmSync(path, { recursive: true, force: true });
  copyFileSync(source, path);
  if (mode !== undefined) chmodSync(path, mode);
}

// Single files whose name PES owns: the installer writes them, so a rollback
// restores the backup over a difference. `pes-models.md` is PES's symlink, so a
// regular file at that path is the user's and stays. Shared user state
// (registration JSON, the model sheet) is never overwritten.
const ownedSingle = (path, state) =>
  path.endsWith(join("hooks", "pes.json")) ||
  /[/\\]opencode[/\\]skills[/\\][^/\\]+$/.test(path) ||
  (path.endsWith(`${sep}pes-models.md`) && state.kind === "symlink");

// Whether the bytes now at a path came from the update rather than the user.
// A missing path was removed by the update. An install record is exact
// evidence. Without one, a file is attributed to the update only when its
// bytes match the distribution the update installed; anything else is user
// data and stays.
const writtenByUpdate = (rel, now, record, pluginRoot) => {
  if (!now) return true;
  if (record) return now.kind === "file" && record.hashes[rel] === now.sha256;
  if (pluginRoot && now.kind === "file") return matchesDistribution(rel, now.sha256, pluginRoot);
  return false;
};

// A cache tree mirrors the plugin under one or more wrapper directories, such
// as `cache/pes/<version>/skills/...`, so try each possible suffix.
function matchesDistribution(rel, hash, pluginRoot) {
  const parts = rel.split(sep);
  for (let index = 0; index < parts.length; index++) {
    const candidate = join(pluginRoot, ...parts.slice(index));
    const stat = lstatSync(candidate, { throwIfNoEntry: false });
    if (stat?.isFile() && sha256(readFileSync(candidate)) === hash) return true;
  }
  return false;
}

function applyEntry(root, rel, entry, payload) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  if (entry.kind === "dir") {
    mkdirSync(target, { recursive: true, mode: entry.mode ?? 0o755 });
    return;
  }
  rmSync(target, { recursive: true, force: true });
  if (entry.kind === "symlink") {
    symlinkSync(entry.target, target);
  } else if (entry.kind === "file") {
    copyFileSync(join(payload, rel), target);
    if (entry.mode !== undefined) chmodSync(target, entry.mode);
  }
}

// Restore one tree entry: put back what the backup has, drop what the update
// added, and keep anything that is neither. The install record is the
// evidence: a file it lists with another hash was written by the update, and a
// file it does not list was not.
function restoreTree(path, state, current, payload, pluginRoot) {
  const restored = [];
  const removed = [];
  const preserved = [];
  const record = recordFor(path);
  const before = new Map((state.entries ?? []).map((entry) => [entry.rel, entry]));
  const after = new Map((current.entries ?? []).map((entry) => [entry.rel, entry]));
  // The install record describes what the update wrote, so it is never evidence
  // about itself: a rollback restores the backed-up record, or removes the one
  // the update added. Leaving either in place makes the next doctor read a
  // healthy-looking record over restored files.
  const installerOwned = (rel) => rel === INSTALL_RECORD;
  for (const [rel, entry] of before) {
    const now = after.get(rel);
    if (equalState(now ?? { kind: "absent" }, entry)) continue;
    if (!installerOwned(rel) && !writtenByUpdate(rel, now, record, pluginRoot)) {
      preserved.push(rel);
      continue;
    }
    applyEntry(path, rel, entry, payload);
    restored.push(rel);
  }
  for (const [rel, entry] of after) {
    if (before.has(rel)) continue;
    // A link is never deleted: only the update's own files are.
    if (entry.kind === "symlink" || (entry.kind !== "dir" && !installerOwned(rel) && !writtenByUpdate(rel, entry, record, pluginRoot))) {
      preserved.push(rel);
      continue;
    }
    if (entry.kind === "dir") continue;
    rmSync(join(path, rel), { recursive: true, force: true });
    removed.push(rel);
  }
  // Directories the update created are dropped once they are empty; one that
  // still holds preserved user files stays.
  const extraDirs = [...after.values()]
    .filter((entry) => entry.kind === "dir" && !before.has(entry.rel))
    .sort((a, b) => b.rel.split(sep).length - a.rel.split(sep).length);
  for (const entry of extraDirs) {
    try {
      rmdirSync(join(path, entry.rel));
      removed.push(entry.rel);
    } catch (err) {
      if (err?.code !== "ENOTEMPTY" && err?.code !== "ENOENT") throw err;
    }
  }
  return { restored, removed, preserved };
}

function removePath(path) {
  rmSync(path, { recursive: true, force: true });
}

// Put the managed paths back. Returns what it restored, removed, and left
// alone, plus `incomplete` when a path still differs from the backup.
export function restoreBackup({ dir, dryRun = false, pluginRoot }) {
  const manifest = loadBackup(dir);
  const restored = [];
  const removed = [];
  const preserved = [];
  const failed = [];
  manifest.entries.forEach((entry, index) => {
    const { path, tree, state } = entry;
    const current = readState(path);
    const payload = join(dir, PAYLOAD, String(index));
    if (equalState(current, state)) return;
    try {
      if (state.kind === "absent") {
        if (!looksLikePes(path, current)) {
          preserved.push({ path, reason: "created after the backup and not PES output" });
          return;
        }
        if (!dryRun) removePath(path);
        removed.push(path);
        return;
      }
      if (tree) {
        if (dryRun) {
          restored.push(path);
          return;
        }
        const result = restoreTree(path, state, current, payload, pluginRoot);
        restored.push(...result.restored.map((rel) => join(path, rel)));
        removed.push(...result.removed.map((rel) => join(path, rel)));
        preserved.push(...result.preserved.map((rel) => ({ path: join(path, rel), reason: "changed after the backup" })));
        return;
      }
      if (current.kind !== "absent" && !ownedSingle(path, state)) {
        preserved.push({ path, reason: "shared user state that changed after the backup" });
        return;
      }
      if (!dryRun) {
        if (state.kind === "symlink") {
          removePath(path);
          symlinkSync(state.target, path);
        } else if (state.kind === "file") {
          restoreFile(payload, path, state.mode);
        }
      }
      restored.push(path);
    } catch (err) {
      failed.push({ path, error: err.message });
    }
  });
  const incomplete = [];
  if (!dryRun) {
    const covered = (path, list) => list.some((entry) => entry.path === path || entry.path.startsWith(path + sep));
    for (const { path, state } of manifest.entries) {
      if (equalState(readState(path), state)) continue;
      if (covered(path, preserved) || covered(path, failed)) continue;
      incomplete.push(path);
    }
  }
  return { dir, restored, removed, preserved, failed, incomplete, dryRun };
}

function render({ command, manifest, result }, home) {
  const lines = [`${command} ${home}`];
  if (manifest) {
    const present = manifest.entries.filter(({ state }) => state.kind !== "absent").length;
    lines.push(`  recorded ${manifest.entries.length} paths (${present} present, ${manifest.entries.length - present} absent) in ${manifest.createdAt}`);
  }
  if (result) {
    lines.push(`  restored ${result.restored.length}, removed ${result.removed.length}, preserved ${result.preserved.length}`);
    for (const entry of result.preserved) lines.push(`  preserved ${entry.path.replace(home, "~")}: ${entry.reason}`);
    for (const entry of result.failed) lines.push(`  FAILED ${entry.path.replace(home, "~")}: ${entry.error}`);
    if (result.incomplete.length) lines.push(`  incomplete: ${result.incomplete.map((path) => path.replace(home, "~")).join(", ")}`);
    else if (!result.dryRun) lines.push("  every managed path matches the backup");
  }
  return lines.join("\n");
}

function main() {
  const { values, positionals } = parseArgs({
    options: {
      dir: { type: "string" },
      "plugin-root": { type: "string" },
      json: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
    },
    allowPositionals: true,
  });
  const [command] = positionals;
  if (!["create", "restore"].includes(command)) {
    console.error("usage: pes-backup <create|restore> [--dir <path>] [--dry-run] [--json]");
    process.exit(2);
  }
  const home = homedir();
  const env = process.env;
  if (command === "restore" && !values.dir) {
    console.error("usage: pes-backup restore --dir <backup directory created by `pes-backup create`>");
    process.exit(2);
  }
  const dir = values.dir ?? join(home, ".pes-backups", new Date().toISOString().replace(/[:.]/g, "-"));
  if (command === "create") {
    const { manifest } = createBackup({ dir, env, home });
    const report = { command, dir, manifest };
    console.log(values.json ? JSON.stringify(report, null, 2) : render({ command: "backed up", manifest }, home));
    return;
  }
  const result = restoreBackup({ dir, dryRun: values["dry-run"], pluginRoot: values["plugin-root"] ?? join(ROOT, "plugins", "pes") });
  const report = { command, dir, result };
  console.log(values.json ? JSON.stringify(report, null, 2) : render({ command: "restored", result }, home));
  process.exitCode = result.failed.length || result.incomplete.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
