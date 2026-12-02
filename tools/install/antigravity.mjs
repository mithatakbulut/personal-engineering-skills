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

import { check, readJson, tempBeside } from "./common.mjs";
import { withLock } from "./lock.mjs";
import { INSTALL_RECORD } from "../plugin.mjs";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// The lock lives beside the plugin directory. A second installer waits for it,
// then re-reads the state, so a concurrent run converges instead of racing.
const LOCK_NAME = ".pes-antigravity.lock";
// A bounded retry: re-read the tree and preserve whatever landed after us.
const ATTEMPTS = 3;

// Development dependencies are never part of an installation, even when the
// installer runs from a maintainer checkout that has them.
const EXCLUDED = new Set(["node_modules", ".git", ".DS_Store"]);
const include = (source) => !EXCLUDED.has(source.split(/[/\\]/).pop());

function* walkFiles(dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDED.has(entry.name)) continue;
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
      yield { rel, kind: "dir", mode: lstatSync(full).mode & 0o777 };
      yield* walkTree(full, rel);
    } else if (entry.isSymbolicLink()) {
      yield { rel, kind: "symlink", target: readlinkSync(full) };
    } else if (entry.isFile()) {
      yield { rel, kind: "file", hash: sha256(readFileSync(full)), mode: lstatSync(full).mode & 0o777 };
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
    entries.push({ rel: ".", kind: "dir", mode: stat.mode & 0o777 }, ...walkTree(path));
    files = new Set(entries.filter((entry) => entry.kind === "file" || entry.kind === "symlink").map((entry) => entry.rel));
  } else if (stat.isSymbolicLink()) {
    entries.push({ rel: ".", kind: "symlink", target: readlinkSync(path) });
  } else if (stat.isFile()) {
    entries.push({ rel: ".", kind: "file", hash: sha256(readFileSync(path)), mode: stat.mode & 0o777 });
  } else {
    entries.push({ rel: ".", kind: "other" });
  }
  const fingerprint = sha256(entries.map((entry) => JSON.stringify(entry)).sort().join("\n"));
  return { fingerprint, files };
}

// Modes are meaningless on Windows, where chmod only toggles the read-only bit.
const MODES = process.platform !== "win32";
const modeOf = (path) => statSync(path).mode & 0o777;

function writeAntigravityRecord(fresh, version) {
  const hashes = {};
  const modes = {};
  for (const rel of walkFiles(fresh)) {
    hashes[rel] = sha256(readFileSync(join(fresh, rel)));
    if (MODES) modes[rel] = modeOf(join(fresh, rel));
  }
  const record = { installer: "pes", version, files: Object.keys(hashes), hashes, ...(MODES ? { modes } : {}) };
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
    record.files.every((rel) => typeof rel === "string" && typeof record.hashes[rel] === "string") &&
    (record.modes === undefined || (record.modes !== null && typeof record.modes === "object"));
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
// released only while every file the release ships matches, at the same mode,
// and its hooks.json is the one this run writes. A manifest check alone would
// miss a changed skill file or a same-version release that added or dropped one.
const GENERATED = new Set(["hooks.json", INSTALL_RECORD]);
const sameFile = (a, b) => readFileSync(a).equals(readFileSync(b)) && (!MODES || modeOf(a) === modeOf(b));
const expectedFiles = (pluginRoot) => [...walkFiles(pluginRoot)].filter((rel) => !GENERATED.has(rel));

const intact = (path, { pluginRoot, platform }) =>
  existsSync(join(path, ANTIGRAVITY_MANIFEST)) &&
  expectedFiles(pluginRoot).every((file) => {
    const full = join(path, file);
    return lstatSync(full, { throwIfNoEntry: false })?.isFile() && sameFile(join(pluginRoot, file), full);
  }) &&
  existsSync(join(path, "hooks.json")) &&
  readFileSync(join(path, "hooks.json"), "utf8") === hooksFile(platform);

// Every expected release file that is missing, changed, or has the wrong mode,
// plus a file the record still owns that the release has dropped. The latter is
// PES output (the record proves it), so a repair removes it instead of leaving
// a stale runtime file behind.
const releaseDrift = (path, record, pluginRoot) => {
  const expected = new Set(expectedFiles(pluginRoot));
  const drift = [...expected].filter((rel) => {
    const full = join(path, rel);
    return !lstatSync(full, { throwIfNoEntry: false })?.isFile() || !sameFile(join(pluginRoot, rel), full);
  });
  if (record) {
    for (const rel of record.files) {
      if (GENERATED.has(rel) || expected.has(rel)) continue;
      if (lstatSync(join(path, rel), { throwIfNoEntry: false })) drift.push(rel);
    }
  }
  return drift;
};

const recordDamage = (path, record) =>
  record.files.filter((rel) => {
    const full = join(path, rel);
    const stat = lstatSync(full, { throwIfNoEntry: false });
    if (!stat?.isFile() || sha256(readFileSync(full)) !== record.hashes[rel]) return true;
    return MODES && record.modes?.[rel] !== undefined && modeOf(full) !== record.modes[rel];
  });

// A doctor that only checked the manifest and the hook files would report an
// installation healthy after another skill file was corrupted.
const damagedFiles = (path, record, pluginRoot) => [...new Set([...releaseDrift(path, record, pluginRoot), ...recordDamage(path, record)])];

// A legacy install has no record. Compare the copy against the release it
// claims to be, rather than trusting the manifest and the hook files alone.
// `hooks.json` is generated per platform, so it is compared by `intact`.
const legacyDamage = (path, pluginRoot) => releaseDrift(path, undefined, pluginRoot);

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
    if (before === version && releaseDrift(path, record, pluginRoot).length === 0 && intact(path, { pluginRoot, platform })) return [];

    const fresh = tempBeside(path);
    let old;
    let preserved = [];
    try {
      cpSync(pluginRoot, fresh, { recursive: true, filter: include });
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
  return withLock(dirname(path), LOCK_NAME, () => installLocked(path, { pluginRoot, version, skills, platform }));
}

export function doctorAntigravity(home, { pluginRoot, version, skills, hint, platform = process.platform }) {
  const path = installPath(home);
  const record = readRecord(path);
  const installed = record?.version ?? installedVersion(path);
  const whole = intact(path, { pluginRoot, skills, platform });
  const damaged = existsSync(path) ? (record ? damagedFiles(path, record, pluginRoot) : legacyDamage(path, pluginRoot)) : [];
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
          : damaged.length
            ? `${installed}, but ${damaged.length} managed file${damaged.length === 1 ? " is" : "s are"} missing or changed: ${few}`
            : !whole
              ? `${installed}, but its files at ${path} are missing or changed`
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
