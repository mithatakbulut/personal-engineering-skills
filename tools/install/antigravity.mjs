// Antigravity: T3 starts each antigravity instance on Antigravity CLI 1.5.0 or
// newer as `<cli> acp --gemini-dir <profile>`, where the profile is <T3 userdata>/providers/antigravity/<the
// SHA-256 of the instance ID> (apps/server antigravityAuthSupport.ts), and agy
// discovers a plugin at <profile>/config/plugins/<dir>. `agy plugin install`
// writes ~/.gemini whatever GEMINI_HOME says, so the installer copies the
// plugin tree into each profile itself. The older ACP runtime (1.4.x) that
// earlier T3 releases installed loads no plugins or session-start hooks.
//
// PES owns this file: `tools/sync-upstream.mjs` preserves it instead of
// regenerating it, because the install record, the local-change preservation,
// and the concurrent-modification guard are all PES behaviour.
import { createHash } from "node:crypto";
import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import { check, pluginIntact, readJson, tempBeside } from "./common.mjs";
import { INSTALL_RECORD } from "../plugin.mjs";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// The lock lives beside the plugin directory. A second installer waits for it,
// then re-reads the state, so a concurrent run converges instead of racing.
const LOCK_NAME = ".pes-antigravity.lock";
const LOCK_STALE_MS = 10 * 60 * 1000;
const LOCK_WAIT_MS = 100;
const LOCK_TRIES = 50;
// A bounded retry: re-read the tree and preserve whatever landed after us.
const ATTEMPTS = 3;

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function* walkFiles(dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) yield* walkFiles(join(dir, entry.name), join(prefix, entry.name));
    else yield join(prefix, entry.name);
  }
}

// Every entry under `dir`, without following a symlink.
function* walkTree(dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = join(prefix, entry.name);
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      yield { rel, kind: "dir" };
      yield* walkTree(full, rel);
    } else if (entry.isSymbolicLink()) {
      yield { rel, kind: "symlink", target: readlinkSync(full) };
    } else if (entry.isFile()) {
      yield { rel, kind: "file", hash: sha256(readFileSync(full)) };
    } else {
      yield { rel, kind: "other" };
    }
  }
}

// What the installer inspected. Comparing two of these catches a file that a
// user, an editor, or another process changed while the installer ran.
function snapshot(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return { fingerprint: "absent", files: new Set() };
  const entries = [];
  let files = new Set();
  if (stat.isDirectory()) {
    entries.push({ rel: ".", kind: "dir" }, ...walkTree(path));
    files = new Set(entries.filter((entry) => entry.kind === "file" || entry.kind === "symlink").map((entry) => entry.rel));
  } else if (stat.isSymbolicLink()) {
    entries.push({ rel: ".", kind: "symlink", target: readlinkSync(path) });
  } else if (stat.isFile()) {
    entries.push({ rel: ".", kind: "file", hash: sha256(readFileSync(path)) });
  } else {
    entries.push({ rel: ".", kind: "other" });
  }
  const fingerprint = sha256(entries.map((entry) => JSON.stringify(entry)).sort().join("\n"));
  return { fingerprint, files };
}

function staleInfo(lock) {
  let holder = "another process";
  let at;
  try {
    const info = JSON.parse(readFileSync(lock, "utf8"));
    if (info.pid) holder = `pid ${info.pid}`;
    at = Date.parse(info.at);
  } catch {
    // Written by an older installer, or truncated by a crash.
  }
  if (!Number.isFinite(at)) at = statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
  return { stale: !Number.isFinite(at) || Date.now() - at > LOCK_STALE_MS, holder };
}

function withLock(dir, fn) {
  const lock = join(dir, LOCK_NAME);
  for (let attempt = 0; ; attempt++) {
    try {
      const fd = openSync(lock, "wx", 0o600);
      writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
      closeSync(fd);
      break;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      const info = staleInfo(lock);
      if (info.stale) {
        rmSync(lock, { force: true });
        continue;
      }
      if (attempt >= LOCK_TRIES) throw new Error(`${lock} is held by ${info.holder}, so another PES install is running; rerun when it finishes`);
      sleep(LOCK_WAIT_MS);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

function writeAntigravityRecord(fresh, version) {
  const hashes = {};
  for (const rel of walkFiles(fresh)) {
    hashes[rel] = sha256(readFileSync(join(fresh, rel)));
  }
  const record = { installer: "pes", version, files: Object.keys(hashes), hashes };
  writeFileSync(join(fresh, INSTALL_RECORD), JSON.stringify(record, null, 2) + "\n", { flag: "wx" });
}

// A record the installer cannot trust means it cannot tell PES files from the
// user's, so it refuses to replace the directory rather than guess.
function readRecord(path) {
  const file = join(path, INSTALL_RECORD);
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (!stat.isFile()) throw new Error(`${file} is not a regular file, so the installer cannot verify what it owns`);
  let record;
  try {
    record = readJson(file);
  } catch (err) {
    throw new Error(`${file}: ${err.message}`);
  }
  const valid =
    record?.installer === "pes" &&
    Array.isArray(record.files) &&
    record.hashes !== null &&
    typeof record.hashes === "object" &&
    record.files.every((rel) => typeof rel === "string" && typeof record.hashes[rel] === "string");
  if (!valid) throw new Error(`${file} is not a valid PES install record, so the installer left ${path} as it was`);
  return record;
}

// Find the first entry blocking a file copy, without traversing symlinks.
function blockingEntry(root, rel, allowDirectory = false) {
  const parent = dirname(rel);
  if (parent !== ".") {
    const blocked = blockingEntry(root, parent, true);
    if (blocked) return blocked;
  }
  const info = lstatSync(join(root, rel), { throwIfNoEntry: false });
  return info && !(allowDirectory && info.isDirectory()) ? rel : undefined;
}

function localChanges(path, installedFiles, record, pluginRoot, platform) {
  const managed = record ? new Set(record.files) : null;
  const changes = [];
  for (const rel of installedFiles) {
    const installed = join(path, rel);
    const regular = lstatSync(installed).isFile();
    if (managed) {
      if (!managed.has(rel)) changes.push({ rel, added: true });
      else if (!regular || sha256(readFileSync(installed)) !== record.hashes[rel]) changes.push({ rel, added: false });
    } else if (rel === "hooks.json") {
      if (!regular || readFileSync(installed, "utf8") !== hooksFile(platform)) changes.push({ rel, added: false });
    } else {
      const source = join(pluginRoot, rel);
      const sourceFile = blockingEntry(pluginRoot, rel) === rel && lstatSync(source).isFile();
      if (!sourceFile) changes.push({ rel, added: true });
      else if (!regular || !readFileSync(installed).equals(readFileSync(source))) changes.push({ rel, added: false });
    }
  }
  return changes;
}

function preserveLocalChanges(path, fresh, changes) {
  const backups = [];
  const steps = [];
  const copy = (rel, dest) => {
    const target = join(fresh, dest);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(path, rel), target, { verbatimSymlinks: true, force: false, errorOnExist: true });
  };

  // Reserve user-added names before choosing backup names.
  for (const { rel, added } of changes) {
    const blocked = blockingEntry(fresh, rel);
    if (added && !blocked) {
      copy(rel, rel);
      steps.push(`preserved user-added file ${rel}`);
    } else {
      backups.push({ rel, added, base: blocked ?? rel });
    }
  }
  for (const { rel, added, base } of backups) {
    const stem = `${base}.pes-user-backup`;
    let backup = stem;
    for (let n = 1; blockingEntry(fresh, backup); n++) backup = `${stem}.${n}`;
    const dest = backup + rel.slice(base.length);
    copy(rel, dest);
    steps.push(`backed up ${added ? "colliding user-added" : "user-modified"} file ${rel} to ${dest}`);
  }
  return steps;
}

export const ANTIGRAVITY_MANIFEST = ".antigravity-plugin/plugin.json";
// The install directory, which keys Antigravity's enabled state in config.json.
const DIR = "pes";

const installPath = (home) => join(home.dir, "config", "plugins", DIR);
const installedVersion = (path) => (existsSync(join(path, ANTIGRAVITY_MANIFEST)) ? readJson(join(path, ANTIGRAVITY_MANIFEST)).version : undefined);

// agy loads a plugin's hooks only from hooks.json at its root, and runs each
// command in that directory with `sh -c` on Unix and `cmd /c` on Windows. Its
// hooks file has no Windows command, so the installer writes the copy's
// hooks.json for the platform it runs on. The plugin's own root hooks.json is
// Devin's.
const hookCommand = (platform) =>
  platform === "win32" ? "powershell.exe -NoProfile -ExecutionPolicy Bypass -File ./hooks/session-start.ps1 antigravity" : "sh ./hooks/session-start.sh antigravity";
export const hooksFile = (platform) =>
  JSON.stringify({ "pes": { SessionStart: [{ type: "command", command: hookCommand(platform) }] } }, null, 2) + "\n";

// The session-start hook's scripts and what they read. A copy routes as
// released only while each matches the plugin this run installs, and its
// hooks.json is the one this run writes.
const HOOK_FILES = ["hooks/session-start.sh", "hooks/session-start.ps1", "hooks/session-start-context.md", "skills/pes-setup/scripts/read-sheet.sh"];
const intact = (path, { pluginRoot, skills, platform }) =>
  pluginIntact(path, ANTIGRAVITY_MANIFEST, skills) &&
  HOOK_FILES.every((file) => existsSync(join(path, file)) && readFileSync(join(path, file)).equals(readFileSync(join(pluginRoot, file)))) &&
  existsSync(join(path, "hooks.json")) &&
  readFileSync(join(path, "hooks.json"), "utf8") === hooksFile(platform);

// Every file the record owns, and whether its bytes are still what the
// installer wrote. A doctor that only checked the manifest and the hook files
// would report an installation healthy after another skill file was corrupted.
const damagedFiles = (path, record) =>
  record.files.filter((rel) => {
    const full = join(path, rel);
    const stat = lstatSync(full, { throwIfNoEntry: false });
    return !stat?.isFile() || sha256(readFileSync(full)) !== record.hashes[rel];
  });

// A legacy install has no record. Compare the copy against the release it
// claims to be, rather than trusting the manifest and the hook files alone.
// `hooks.json` is generated per platform, so it is compared by `intact`.
const legacyDamage = (path, pluginRoot) =>
  [...walkFiles(pluginRoot)]
    .filter((rel) => rel !== "hooks.json" && rel !== INSTALL_RECORD)
    .filter((rel) => {
      const full = join(path, rel);
      const stat = lstatSync(full, { throwIfNoEntry: false });
      return !stat?.isFile() || !readFileSync(full).equals(readFileSync(join(pluginRoot, rel)));
    });

// config.json wins over the manifest wherever it has an entry, and the
// manifest ships the plugin on.
const enabled = (home) => {
  const config = join(home.dir, "config", "config.json");
  return !existsSync(config) || readJson(config).plugins?.[DIR]?.enabled !== false;
};

function installLocked(path, { pluginRoot, version, skills, platform }) {
  for (let attempt = 1; ; attempt++) {
    const existing = lstatSync(path, { throwIfNoEntry: false });
    if (existing && !existing.isDirectory()) throw new Error(`Cannot update Antigravity plugin at ${path}: expected a directory`);
    const record = readRecord(path);
    const before = record?.version ?? installedVersion(path);
    const inspected = snapshot(path);
    const installedFiles = new Set(inspected.files);
    installedFiles.delete(INSTALL_RECORD);
    const changes = localChanges(path, installedFiles, record, pluginRoot, platform);
    const managedChanged = changes.some(({ added }) => !added) || record?.files.some((rel) => !installedFiles.has(rel));
    if (before === version && !managedChanged && intact(path, { pluginRoot, skills, platform })) return [];

    const fresh = tempBeside(path);
    let old;
    let preserved = [];
    try {
      cpSync(pluginRoot, fresh, { recursive: true });
      writeFileSync(join(fresh, "hooks.json"), hooksFile(platform));
      writeAntigravityRecord(fresh, version);
      preserved = preserveLocalChanges(path, fresh, changes);
      // Re-checked just before the swap, so a file added or edited during the
      // copy is preserved on the next attempt instead of discarded with `old`.
      if (snapshot(path).fingerprint !== inspected.fingerprint) {
        rmSync(fresh, { recursive: true, force: true });
        if (attempt < ATTEMPTS) continue;
        throw new Error(`${path} changed while the installer ran, so the installer left it as it was; rerun when the file is stable`);
      }
      old = existing ? tempBeside(path) : undefined;
      if (old) renameSync(path, old);
      if (old && snapshot(old).fingerprint !== inspected.fingerprint) {
        renameSync(old, path);
        rmSync(fresh, { recursive: true, force: true });
        if (attempt < ATTEMPTS) continue;
        throw new Error(`${path} changed while the installer ran, so the installer left it as it was; rerun when the file is stable`);
      }
      renameSync(fresh, path);
    } catch (err) {
      rmSync(fresh, { recursive: true, force: true });
      // Rollback: restore the previous tree when the path is still vacant.
      const occupied = err?.code === "ENOTEMPTY" || err?.code === "EEXIST" || err?.code === "EISDIR";
      if (!occupied && old && existsSync(old) && !lstatSync(path, { throwIfNoEntry: false })) {
        renameSync(old, path);
        throw err;
      }
      if (old && existsSync(old)) throw new Error(`${err.message}; the previous installation is preserved at ${old}`);
      throw err;
    }
    if (old) rmSync(old, { recursive: true, force: true });
    const label = before === undefined ? `installed ${version}` : before === version ? `reinstalled ${version}, whose files were missing or changed` : `updated ${before} to ${version}`;
    return [label, ...preserved];
  }
}

export function installAntigravity(home, { pluginRoot, version, skills, platform = process.platform }) {
  const path = installPath(home);
  // T3 creates the profile private, and keeps it so when it starts the instance.
  mkdirSync(home.dir, { recursive: true, mode: 0o700 });
  mkdirSync(dirname(path), { recursive: true });
  return withLock(dirname(path), () => installLocked(path, { pluginRoot, version, skills, platform }));
}

export function doctorAntigravity(home, { pluginRoot, version, skills, hint, platform = process.platform }) {
  const path = installPath(home);
  const record = readRecord(path);
  const installed = record?.version ?? installedVersion(path);
  const whole = intact(path, { pluginRoot, skills, platform });
  const damaged = record ? damagedFiles(path, record) : existsSync(path) ? legacyDamage(path, pluginRoot) : [];
  const on = enabled(home);
  const few = damaged.slice(0, 5).join(", ") + (damaged.length > 5 ? ` and ${damaged.length - 5} more` : "");
  return [
    check(
      "installed",
      installed === version && whole && damaged.length === 0,
      !installed
        ? "not installed"
        : installed !== version
          ? `${installed}, expected ${version}`
          : !whole
            ? `${installed}, but its files at ${path} are missing or changed`
            : damaged.length
              ? `${installed}, but ${damaged.length} managed file${damaged.length === 1 ? " is" : "s are"} missing or changed: ${few}`
              : installed,
      hint,
    ),
    check(
      "files",
      damaged.length === 0,
      damaged.length
        ? `${damaged.length} missing or changed: ${few}`
        : record
          ? `${record.files.length} managed files match`
          : `${record ? record.files.length + " managed files match" : "no install record; compared with this release"}`,
      hint,
    ),
    check("enabled", on, on ? "yes" : `no, ${join(home.dir, "config", "config.json")} turns it off`, `turn pes on in that file's "plugins" map`),
  ];
}
