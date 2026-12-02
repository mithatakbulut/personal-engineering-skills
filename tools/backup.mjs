#!/usr/bin/env node
// Private backup and exact restoration of the paths a PES update can change.
//
// `create` records every PES-managed path, including the ones that do not
// exist yet, so `restore` can tell a file the update created from a file the
// user already had. The backup copies bytes and link targets only: no provider
// credentials, session history, or unrelated provider directories. It is
// created 0700/0600 and says so in its manifest.
//
// `restore` puts back what the backup holds, removes only content it can prove
// the failed update wrote, and leaves a file the user changed after the backup
// in place. It reports a status (`EXACT_RESTORED`, `PARTIAL_PRESERVED`,
// `FAILED`, `DRY_RUN`) and exits nonzero for anything short of an exact
// restoration.
//
// Containment: every write resolves through the home recorded at backup time.
// A root or ancestor that became a symlink to another location is refused
// instead of walked, so an edited manifest or a replaced directory cannot
// redirect the restore outside the PES-managed tree. The CLI always binds the
// manifest to the paths current discovery manages; direct module callers that
// pass no discovery are still bounded by each entry's recorded anchor.
//
// Backup, restore, install, and uninstall take the same per-home PES lock, so
// two PES commands for one home do not interleave. The lock is advisory: a
// provider process that is already writing does not take it, so pause or close
// the affected provider before a genuinely safe restore.
import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { discoverHomes } from "./install/homes.mjs";
import { sheetPath } from "./install/sheet.mjs";
import { hooksFile } from "./install/kiro.mjs";
import { withHomeLocks } from "./install/lock.mjs";
import { INSTALL_RECORD } from "./plugin.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const MANIFEST = "manifest.json";
const PAYLOAD = "payload";
const VERSION = 2;
// Modes are meaningless on Windows, where chmod only toggles the read-only bit.
const MODES = process.platform !== "win32";
const HASH = /^[0-9a-f]{64}$/;
const KINDS = new Set(["absent", "file", "dir", "symlink", "other"]);

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// Canonicalise a path that may not exist yet, so a missing home recorded before
// the installer created it still compares equal through a symlinked ancestor
// such as macOS's /var -> /private/var.
function canonical(path) {
  const resolved = resolve(path);
  if (existsSync(resolved)) return realpathSync(resolved);
  const parent = dirname(resolved);
  if (parent === resolved) return resolved;
  return join(canonical(parent), resolved.slice(parent.length + 1));
}
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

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

// Shared JSON files the installer edits. Only these key paths are PES's; every
// other key, and any edit made after the backup, stays.
const CLAUDE_SETTINGS_KEYS = [
  ["extraKnownMarketplaces", "pes"],
  ["enabledPlugins", "pes@pes"],
];
const CLAUDE_INSTALLED_KEYS = [["plugins", "pes@pes"]];
const CLAUDE_MARKETPLACES_KEYS = [["pes"]];
const KNOWN_SCOPES = {
  "settings.json": CLAUDE_SETTINGS_KEYS,
  "plugins/installed_plugins.json": CLAUDE_INSTALLED_KEYS,
  "plugins/known_marketplaces.json": CLAUDE_MARKETPLACES_KEYS,
};

// Every path a PES update can touch, with `tree` marking a directory PES owns
// outright. `anchor` is the configured home the path lives under; restore
// revalidates it before writing. Shared files carry a `scope`: a JSON key set
// PES owns, or `opaque` for provider state (Codex config.toml) whose native
// owner cannot be safely rewritten field by field.
export function pesPaths({ env, home, homes, pluginRoot }) {
  const targets = homes ?? discoverHomes({ env, home }).homes;
  const plugin = resolve(pluginRoot ?? join(ROOT, "plugins", "pes"));
  const shippedSkills = existsSync(join(plugin, "skills")) ? readdirSync(join(plugin, "skills"), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name) : [];
  const found = new Map();
  const add = (path, options = {}) =>
    found.set(resolve(path), {
      path: resolve(path),
      anchor: resolve(options.anchor ?? dirname(resolve(path))),
      rel: options.rel ?? relative(resolve(options.anchor ?? dirname(resolve(path))), resolve(path)),
      tree: options.tree === true,
      scope: options.scope,
    });
  for (const target of targets) {
    if (target.harness === "antigravity") {
      add(join(target.dir, "config", "plugins", "pes"), { tree: true, anchor: target.dir });
    } else if (target.harness === "kiro") {
      add(join(target.dir, "pes"), { tree: true, anchor: target.dir });
      add(join(target.dir, "hooks", "pes.json"), { anchor: target.dir });
      // Every link this installation can create, present or absent. An absent
      // link is what a failed first install leaves behind.
      for (const name of shippedSkills) add(join(target.dir, "skills", name), { anchor: target.dir });
      for (const link of kiroSkillLinks(target.dir)) add(link, { anchor: target.dir });
    } else {
      add(join(target.dir, "plugins", "cache", "pes"), { tree: true, anchor: target.dir });
      add(join(target.dir, "plugins", "marketplaces", "pes"), { tree: true, anchor: target.dir });
      add(join(target.dir, "pes-models.md"), { anchor: target.dir });
      add(join(target.dir, "plugins", "installed_plugins.json"), {
        anchor: target.dir,
        scope: { type: "json", keys: target.harness === "claude" ? CLAUDE_INSTALLED_KEYS : CLAUDE_INSTALLED_KEYS },
      });
      add(join(target.dir, "plugins", "known_marketplaces.json"), {
        anchor: target.dir,
        scope: { type: "json", keys: CLAUDE_MARKETPLACES_KEYS },
      });
      if (target.harness === "claude") {
        add(join(target.dir, "settings.json"), { anchor: target.dir, scope: { type: "json", keys: CLAUDE_SETTINGS_KEYS } });
      } else {
        // Codex writes hook trust through its app-server. The file is captured
        // so corruption is visible, but it is never rewritten from a backup.
        add(join(target.dir, "config.toml"), { anchor: target.dir, scope: { type: "opaque" } });
      }
    }
  }
  const config = xdg(env, home);
  const skills = join(config, "opencode", "skills");
  for (const name of OPENCODE_SKILLS) add(join(skills, name), { anchor: config });
  add(sheetPath(env, home), { anchor: config });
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
      const info = lstatSync(full);
      if (entry.isDirectory()) {
        entries.push({ rel, kind: "dir", mode: info.mode & 0o777 });
        walk(full, rel);
      } else if (entry.isSymbolicLink()) {
        entries.push({ rel, kind: "symlink", target: readlinkSync(full) });
      } else if (entry.isFile()) {
        entries.push({ rel, kind: "file", sha256: sha256(readFileSync(full)), mode: info.mode & 0o777 });
      } else {
        entries.push({ rel, kind: "other" });
      }
    }
  };
  walk(path, "");
  return { kind: "dir", mode: stat.mode & 0o777, entries };
}

const sortEntries = (entries) => [...entries].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
const modeEqual = (a, b) => !MODES || a.mode === b.mode;
const fileEqual = (a, b) => a.sha256 === b.sha256 && modeEqual(a, b);

function equalState(a, b) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "absent") return true;
  if (a.kind === "symlink") return a.target === b.target;
  if (a.kind === "file") return fileEqual(a, b);
  if (a.kind !== "dir") return false;
  if (!modeEqual(a, b)) return false;
  const left = sortEntries(a.entries ?? []);
  const right = sortEntries(b.entries ?? []);
  if (left.length !== right.length) return false;
  return left.every((entry, index) => {
    const other = right[index];
    if (entry.rel !== other.rel || entry.kind !== other.kind) return false;
    if (entry.kind === "file") return fileEqual(entry, other);
    if (entry.kind === "dir") return modeEqual(entry, other);
    if (entry.kind === "symlink") return entry.target === other.target;
    return true;
  });
}

const REDACTED = "$pesRedacted";
const SECRET_KEY = /(?:token|secret|password|passwd|api[-_]?key|credential|authorization|cookie|private[-_]?key)/i;
// A secret can be the value, not just the key: URL userinfo and common token
// prefixes are redacted too, so an edited source URL cannot persist a token.
const SECRET_VALUE = /\/\/[^/\s@]+@|[?&](?:access_token|token|auth|api_key|key)=|\bBearer\s+[A-Za-z0-9._-]{8,}|\b(?:sk|pk|ghp|gho|ghu|ghs|ghr|github_pat|xox[baprs]|AKIA)[-_A-Za-z0-9]{8,}/;
const DANGEROUS_PARTS = new Set(["__proto__", "constructor", "prototype"]);

// A value safe to store: credential-shaped keys and values become a marker,
// so a restore leaves the current secret untouched instead of persisting it.
function sanitizeScoped(value) {
  if (typeof value === "string") return SECRET_VALUE.test(value) ? { [REDACTED]: true } : value;
  if (Array.isArray(value)) return value.map(sanitizeScoped);
  if (value === null || typeof value !== "object") return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (DANGEROUS_PARTS.has(key)) continue;
    out[key] = SECRET_KEY.test(key) ? { [REDACTED]: true } : sanitizeScoped(child);
  }
  return out;
}

const isRedacted = (value) => value !== null && typeof value === "object" && value[REDACTED] === true;

// One scoped value: `{ present, value }` at a key path.
function readScoped(text, keys) {
  let data;
  try {
    data = text === undefined ? {} : JSON.parse(text);
  } catch {
    return { invalid: true };
  }
  const values = keys.map((key) => {
    let node = data;
    for (const part of key) {
      if (node === null || typeof node !== "object" || !Object.hasOwn(node, part)) return { key, present: false };
      node = node[part];
    }
    return { key, present: true, value: sanitizeScoped(clone(node)) };
  });
  return { values };
}

const sameScoped = (a, b) =>
  !a.invalid &&
  !b.invalid &&
  a.values.length === b.values.length &&
  a.values.every((entry, index) => {
    const other = b.values[index];
    return JSON.stringify(entry.key) === JSON.stringify(other.key) && entry.present === other.present && (!entry.present || JSON.stringify(entry.value) === JSON.stringify(other.value));
  });

// Restore a scoped value while leaving a credential the backup did not store
// untouched. Non-secret keys follow the backup exactly.
function mergeScoped(current, value) {
  if (isRedacted(value)) return current;
  if (value === null || typeof value !== "object" || Array.isArray(value)) return clone(value);
  const base = current !== null && typeof current === "object" && !Array.isArray(current) ? current : {};
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (DANGEROUS_PARTS.has(key)) continue;
    out[key] = mergeScoped(base[key], child);
  }
  for (const [key, child] of Object.entries(base)) {
    if (!DANGEROUS_PARTS.has(key) && !Object.hasOwn(out, key) && SECRET_KEY.test(key)) out[key] = child;
  }
  return out;
}

function applyScopedKeys(data, values, keys) {
  for (const [index, { present, value }] of values.entries()) {
    const key = keys[index];
    let node = data;
    for (const part of key.slice(0, -1)) {
      if (node[part] === null || typeof node[part] !== "object" || Array.isArray(node[part])) node[part] = {};
      node = node[part];
    }
    const leaf = key[key.length - 1];
    if (DANGEROUS_PARTS.has(leaf)) throw new Error(`unsafe JSON key ${leaf}`);
    if (present) node[leaf] = mergeScoped(node[leaf], value);
    else delete node[leaf];
  }
  return data;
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

function copyEntry(entry, payload) {
  // Scoped JSON keeps only allowed values in the manifest; opaque provider
  // configuration keeps only its fingerprint. Neither raw file is copied.
  if (entry.scope) return;
  const state = entry.state;
  if (state.kind === "file") {
    copyFileSync(entry.path, payload);
    chmodSync(payload, 0o600);
  } else if (state.kind === "dir") {
    copyTree(entry.path, payload);
  }
}

// Verify that the payload still holds the bytes the manifest describes. A
// missing, truncated, or edited payload is corrupt, and restore must refuse it
// before touching any managed path.
export function verifyBackup(dir, manifest = loadBackup(dir)) {
  const problems = [];
  manifest.entries.forEach((entry, index) => {
    const payload = join(dir, PAYLOAD, String(index));
    const { state } = entry;
    // Scoped JSON and opaque provider configuration keep no payload. Their
    // allowed values or fingerprint are in the manifest, not raw bytes.
    if (entry.scope) return;
    if (state.kind === "file") {
      const bytes = readFileSync(payload, { throwIfNoEntry: false });
      if (bytes === null || sha256(bytes) !== state.sha256) problems.push(`${entry.path}: payload is missing or corrupt`);
    } else if (state.kind === "dir") {
      for (const item of state.entries ?? []) {
        if (item.kind !== "file") continue;
        const bytes = readFileSync(join(payload, item.rel), { throwIfNoEntry: false });
        if (bytes === null || sha256(bytes) !== item.sha256) problems.push(`${entry.path}: payload ${item.rel} is missing or corrupt`);
      }
    }
  });
  if (problems.length) throw new Error(`backup ${dir} is incomplete or corrupt:\n  ${problems.join("\n  ")}`);
}

function normalizedRelative(rel) {
  if (typeof rel !== "string" || rel.length === 0 || isAbsolute(rel)) return false;
  const normalized = resolve("/", rel).slice(1);
  if (normalized !== rel.split(sep).join("/")) return false;
  return !rel.split(/[/\\]/).some((part) => part === ".." || part === "." || part === "");
}

function validateState(label, state) {
  if (!state || !KINDS.has(state.kind)) throw new Error(`${label}: invalid state kind`);
  if (state.kind === "file") {
    if (!HASH.test(state.sha256 ?? "") || !Number.isInteger(state.mode)) throw new Error(`${label}: invalid file state`);
  } else if (state.kind === "dir") {
    if (!Number.isInteger(state.mode) || !Array.isArray(state.entries)) throw new Error(`${label}: invalid directory state`);
    const seen = new Set();
    for (const entry of state.entries) {
      if (!normalizedRelative(entry.rel) || seen.has(entry.rel) || !KINDS.has(entry.kind)) throw new Error(`${label}: invalid entry ${String(entry.rel)}`);
      seen.add(entry.rel);
      if (entry.kind === "file" && (!HASH.test(entry.sha256 ?? "") || !Number.isInteger(entry.mode))) throw new Error(`${label}: invalid file entry ${entry.rel}`);
      if (entry.kind === "dir" && !Number.isInteger(entry.mode)) throw new Error(`${label}: invalid directory entry ${entry.rel}`);
      if (entry.kind === "symlink" && typeof entry.target !== "string") throw new Error(`${label}: invalid symlink entry ${entry.rel}`);
    }
  } else if (state.kind === "symlink" && typeof state.target !== "string") {
    throw new Error(`${label}: invalid symlink state`);
  }
}

// A manifest is data, not authority. Paths must be anchored and relative to
// their anchor, unique, and within the set this run's discovery manages.
export function validateManifest(manifest, { allowed } = {}) {
  if (manifest?.version !== VERSION || !Array.isArray(manifest.entries)) throw new Error(`${MANIFEST} is not a backup this tool wrote`);
  const seen = new Set();
  for (const entry of manifest.entries) {
    const label = `${MANIFEST}: ${entry?.path ?? "entry"}`;
    if (typeof entry.path !== "string" || !isAbsolute(entry.path)) throw new Error(`${label}: path must be absolute`);
    if (typeof entry.anchor !== "string" || !isAbsolute(entry.anchor)) throw new Error(`${label}: anchor must be absolute`);
    if (!normalizedRelative(entry.rel)) throw new Error(`${label}: relative path is not normalized`);
    if (resolve(entry.path) !== resolve(join(entry.anchor, entry.rel))) throw new Error(`${label}: path is outside its anchor`);
    if (seen.has(entry.path)) throw new Error(`${label}: duplicate path`);
    seen.add(entry.path);
    if (entry.scope !== undefined && !["json", "opaque"].includes(entry.scope?.type)) throw new Error(`${label}: invalid scope`);
    const rel = entry.rel.split(sep).join("/");
    const expectedScope = KNOWN_SCOPES[rel];
    if (expectedScope) {
      // A known scoped file cannot opt out of validation by dropping `scope`;
      // an edited manifest would otherwise make arbitrary JSON authoritative.
      if (entry.scope?.type !== "json" || JSON.stringify(entry.scope.keys) !== JSON.stringify(expectedScope)) {
        throw new Error(`${label}: invalid JSON scope for ${rel}`);
      }
      const values = entry.scoped?.values;
      if (!Array.isArray(values) || values.length !== expectedScope.length) throw new Error(`${label}: scoped values do not match the scope`);
      values.forEach((value, index) => {
        if (!Array.isArray(value?.key) || JSON.stringify(value.key) !== JSON.stringify(expectedScope[index])) throw new Error(`${label}: scoped value ${index} has the wrong key`);
        if (value.key.some((part) => typeof part !== "string" || DANGEROUS_PARTS.has(part))) throw new Error(`${label}: unsafe scoped key`);
        if (typeof value.present !== "boolean") throw new Error(`${label}: scoped value ${index} has no presence`);
      });
    } else if (rel === "config.toml") {
      if (entry.scope?.type !== "opaque") throw new Error(`${label}: invalid opaque scope for ${rel}`);
    } else if (entry.scope?.type === "json") {
      throw new Error(`${label}: invalid JSON scope for ${rel}`);
    } else if (entry.scope?.type === "opaque") {
      throw new Error(`${label}: invalid opaque scope for ${rel}`);
    }
    validateState(label, entry.state);
    if (allowed && !allowed.has(resolve(entry.path))) throw new Error(`${label}: not a managed PES path in this installation`);
  }
}

// Record every managed path, including the ones that are absent today, and
// copy the bytes of the ones that exist into a private directory.
function createBackupUnlocked({ dir, env, home, homes, paths, pluginRoot }) {
  const targets = paths ?? pesPaths({ env, home, homes, pluginRoot });
  const existing = lstatSync(dir, { throwIfNoEntry: false });
  if (existing && (!existing.isDirectory() || readdirSync(dir).length > 0)) {
    throw new Error(`${dir} already exists and is not an empty directory; choose a new backup path`);
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  mkdirSync(join(dir, PAYLOAD), { recursive: true, mode: 0o700 });
  const entries = [];
  targets.forEach((target, index) => {
    const path = resolve(target.path);
    const anchor = resolve(target.anchor ?? dirname(path));
    const rel = target.rel ?? relative(anchor, path);
    const entry = {
      path,
      anchor,
      anchorReal: canonical(anchor),
      rel,
      tree: target.tree === true,
      scope: target.scope,
      state: readState(path),
    };
    if (entry.scope?.type === "json") {
      entry.scoped = readScoped(entry.state.kind === "file" ? readFileSync(path, "utf8") : undefined, entry.scope.keys);
    }
    copyEntry(entry, join(dir, PAYLOAD, String(index)));
    entries.push(entry);
  });
  // Snapshot stability: a source that changed during the copy makes the backup
  // a mix of two states, so it is refused instead of published.
  entries.forEach((entry) => {
    if (!equalState(readState(entry.path), entry.state)) throw new Error(`${entry.path} changed while the backup was being written; nothing was published`);
  });
  const manifest = { version: VERSION, createdAt: new Date().toISOString(), root: resolve(home), entries };
  validateManifest(manifest);
  writePrivate(join(dir, MANIFEST), JSON.stringify(manifest, null, 2) + "\n");
  verifyBackup(dir, manifest);
  return { dir, manifest };
}

export function loadBackup(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, MANIFEST), "utf8"));
  if (manifest.version !== VERSION || !Array.isArray(manifest.entries)) {
    throw new Error(`${join(dir, MANIFEST)} is not a backup this tool wrote`);
  }
  return manifest;
}

// A PES install record inside `path`, when it is structurally valid. Its
// hashes are the exact evidence that a file was written by the update rather
// than the user.
function recordFor(path) {
  const file = join(path, INSTALL_RECORD);
  if (!existsSync(file)) return undefined;
  try {
    const record = JSON.parse(readFileSync(file, "utf8"));
    if (record?.installer !== "pes" || !Array.isArray(record.files) || typeof record.hashes !== "object" || record.hashes === null) return undefined;
    if (!record.files.every((rel) => typeof rel === "string" && HASH.test(record.hashes[rel] ?? ""))) return undefined;
    if (record.modes !== undefined && (typeof record.modes !== "object" || record.modes === null)) return undefined;
    return record;
  } catch {
    return undefined;
  }
}

const PLUGIN_MANIFESTS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".antigravity-plugin/plugin.json", ".claude-plugin/marketplace.json"];

const nameOf = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8")).name;
  } catch {
    return undefined;
  }
};

// Whether a directory holds a PES plugin or marketplace, looking a few levels
// down because Claude Code nests its cache as `cache/pes/pes/<version>`. A
// manifest's name must identify PES; its presence alone proves nothing about
// the files beside it. Never follows a symlink.
function hasPesManifest(dir, depth = 2) {
  if (PLUGIN_MANIFESTS.some((rel) => nameOf(join(dir, rel)) === "pes")) return true;
  if (depth <= 0) return false;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (lstatSync(full, { throwIfNoEntry: false })?.isDirectory() && hasPesManifest(full, depth - 1)) return true;
  }
  return false;
}

// Whether a path that did not exist at backup time is PES output now. Used
// only to decide whether to inspect it for removal; individual files still
// need ownership evidence.
function looksLikePes(path, state) {
  if (state.kind === "dir") {
    try {
      return recordFor(path) !== undefined || hasPesManifest(path);
    } catch {
      return false;
    }
  }
  if (state.kind === "symlink") {
    return (
      /[/\\](?:plugins[/\\]pes|pes[/\\](?:skills|hooks))[/\\]/.test(state.target) ||
      path.endsWith(join("hooks", "pes.json")) ||
      /[/\\]opencode[/\\]skills[/\\][^/\\]+$/.test(path) ||
      path.endsWith(`${sep}pes-models.md`)
    );
  }
  // A regular file where PES writes a link is the user's, or a Windows copy
  // made because the system refused a symlink. Either way it is not removed
  // without a backup record; only the generated hook file is PES's alone.
  return path.endsWith(join("hooks", "pes.json"));
}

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

// Whether the bytes now at a path came from the update rather than the user.
// A missing path was removed by the update. An install record is exact
// evidence. Without one, a file is attributed to the update only when its
// bytes match the distribution the update installed; anything else is user
// data and stays.
const writtenByUpdate = (rel, now, record, pluginRoot) => {
  if (!now || now.kind === "absent") return true;
  if (record) return now.kind === "file" && record.hashes[rel] === now.sha256;
  return pluginRoot !== undefined && now.kind === "file" && matchesDistribution(rel, now.sha256, pluginRoot);
};

// Resolve a path inside its recorded anchor without walking a replaced
// symlink. The anchor itself may legitimately be a dotfiles symlink, but only
// to the exact real path recorded at backup time.
function containedPath(entry) {
  if (entry.rel === ".." || entry.rel.startsWith(`..${sep}`) || isAbsolute(entry.rel)) {
    throw new Error(`${entry.rel} is outside ${entry.anchor}`);
  }
  const currentAnchor = canonical(entry.anchor);
  if (currentAnchor !== entry.anchorReal) {
    throw new Error(`${entry.anchor} now resolves to ${currentAnchor}, not the ${entry.anchorReal} recorded at backup time`);
  }
  const target = resolve(join(currentAnchor, entry.rel));
  const parts = entry.rel.split(sep);
  let cursor = currentAnchor;
  for (const part of parts.slice(0, -1)) {
    cursor = join(cursor, part);
    const stat = lstatSync(cursor, { throwIfNoEntry: false });
    if (!stat) return { target, created: true };
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error(`${cursor} is not a directory PES manages, so ${target} cannot be restored safely`);
  }
  return { target };
}

// All the paths a manifest may touch in this installation: the same discovery
// the installer uses. A manifest edited to name /etc does not match.
function allowedPaths({ env, home, homes, paths, pluginRoot }) {
  const current = paths ?? pesPaths({ env, home, homes, pluginRoot });
  return new Set(current.map(({ path }) => resolve(path)));
}

function restoreFile(source, path, mode) {
  mkdirSync(dirname(path), { recursive: true });
  rmSync(path, { recursive: true, force: true });
  copyFileSync(source, path);
  if (mode !== undefined) chmodSync(path, mode);
}

const relKey = (entry) => entry.rel.split(sep).join("/");
const linkTarget = (path) => resolve(dirname(path), readlinkSync(path));
const sameReal = (a, b) => {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return resolve(a) === resolve(b);
  }
};

// Whether the current entry at a single managed path is PES's own output. A
// reserved filename is not evidence: a user hook, a foreign link, and a
// regular model sheet all stay. Only the exact generated hook, the exact
// installer-owned hook recorded by the Kiro copy, the expected sheet link, or
// the expected skill link counts.
function singlePathOwned(entry, current, { pluginRoot, env, home, recordHooks } = {}) {
  if (current.kind === "absent") return true;
  const rel = relKey(entry);
  const target = join(entry.anchorReal ?? entry.anchor, entry.rel);
  if (rel === "hooks/pes.json" && current.kind === "file") {
    const root = join(entry.anchorReal ?? entry.anchor, "pes");
    const record = recordFor(root);
    const hooks = record ? [record.hooks].flat() : (recordHooks ?? []);
    if (hooks.filter(Boolean).includes(current.sha256)) return true;
    try {
      return readFileSync(target, "utf8") === hooksFile(root);
    } catch {
      return false;
    }
  }
  if (rel === "pes-models.md" && current.kind === "symlink") {
    return Boolean(env && home) && sameReal(linkTarget(target), sheetPath(env, home));
  }
  if ((rel.startsWith("opencode/skills/") || rel.startsWith("skills/")) && current.kind === "symlink") {
    const name = rel.split("/").pop();
    if (rel.startsWith("skills/")) return sameReal(linkTarget(target), join(entry.anchorReal ?? entry.anchor, "pes", "skills", name));
    return Boolean(pluginRoot) && sameReal(linkTarget(target), join(pluginRoot, "skills", name));
  }
  return false;
}

// File-level removal for a tree that did not exist at backup time. Only files
// the install record lists (with matching bytes), the record itself, or files
// that match the release are removed. User files, modified files, and every
// symlink stay; directories are dropped only once empty.
function removePesTree(path, record, pluginRoot) {
  const removed = [];
  const preserved = [];
  const entries = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? join(prefix, entry.name) : entry.name;
      const full = join(dir, entry.name);
      entries.push({ rel, kind: entry.isDirectory() ? "dir" : entry.isSymbolicLink() ? "symlink" : entry.isFile() ? "file" : "other" });
      if (entry.isDirectory()) walk(full, rel);
    }
  };
  walk(path, "");
  for (const entry of entries) {
    const full = join(path, entry.rel);
    if (entry.kind === "dir") continue;
    if (entry.kind === "symlink") {
      preserved.push(entry.rel);
      continue;
    }
    if (entry.kind !== "file") {
      preserved.push(entry.rel);
      continue;
    }
    const hash = sha256(readFileSync(full));
    // A manifest alone never proves the files beside it. Without a record, the
    // file must match the release this run installed.
    const proven =
      entry.rel === INSTALL_RECORD ||
      (record && record.hashes[entry.rel] === hash) ||
      (!record && pluginRoot !== undefined && matchesDistribution(entry.rel, hash, pluginRoot));
    if (!proven) {
      preserved.push(entry.rel);
      continue;
    }
    rmSync(full, { force: true });
    removed.push(entry.rel);
  }
  const dirs = entries.filter((entry) => entry.kind === "dir").sort((a, b) => b.rel.split(sep).length - a.rel.split(sep).length);
  for (const entry of dirs) {
    try {
      rmdirSync(join(path, entry.rel));
      removed.push(entry.rel);
    } catch (err) {
      if (err?.code !== "ENOTEMPTY" && err?.code !== "ENOENT") throw err;
    }
  }
  if (!readdirSync(path).length) {
    rmdirSync(path);
    removed.push(".");
    return { removed, preserved, removedRoot: true };
  }
  return { removed, preserved, removedRoot: false };
}

// Restore one tree entry: put back what the backup has, drop only what the
// update demonstrably added, and keep anything that is neither. The install
// record is the evidence: a file it lists with another hash was written by the
// update, and a file it does not list was not.
function restoreTree(path, state, current, payload, pluginRoot) {
  const restored = [];
  const removed = [];
  const preserved = [];
  const record = recordFor(path);
  const before = new Map((state.entries ?? []).map((entry) => [entry.rel, entry]));
  const after = new Map((current.entries ?? []).map((entry) => [entry.rel, entry]));
  const treeAnchor = { anchor: path, anchorReal: realpathSync(path) };
  // The install record describes what the update wrote, so it is never evidence
  // about itself: a rollback restores the backed-up record, or removes the one
  // the update added. Leaving either in place makes the next doctor read a
  // healthy-looking record over restored files.
  const installerOwned = (rel) => rel === INSTALL_RECORD;
  for (const [rel, entry] of before) {
    const now = after.get(rel);
    if (equalState(now ?? { kind: "absent" }, entry)) continue;
    const owned = installerOwned(rel) || writtenByUpdate(rel, now, record, pluginRoot);
    if (!owned) {
      preserved.push(rel);
      continue;
    }
    if (now?.kind === "symlink" && entry.kind !== "symlink") {
      preserved.push(rel);
      continue;
    }
    const target = containedPath({ ...treeAnchor, rel });
    applyEntry(target.target, rel, entry, payload, path);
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
    const target = containedPath({ ...treeAnchor, rel });
    rmSync(target.target, { recursive: true, force: true });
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
  if (MODES && state.mode !== undefined && lstatSync(path).isDirectory()) chmodSync(path, state.mode);
  return { restored, removed, preserved };
}

// `applyEntry` writes the backup's content at an already-contained target.
// `root` and `rel` are only used to locate the payload.
function applyEntry(target, rel, entry, payload, root) {
  if (entry.kind === "dir") {
    mkdirSync(target, { recursive: true, mode: entry.mode ?? 0o755 });
    if (MODES && entry.mode !== undefined) chmodSync(target, entry.mode);
    return;
  }
  rmSync(target, { recursive: true, force: true });
  if (entry.kind === "symlink") {
    symlinkSync(entry.target, target);
  } else if (entry.kind === "file") {
    copyFileSync(join(payload, rel), target);
    if (MODES && entry.mode !== undefined) chmodSync(target, entry.mode);
  }
}

function removePath(path) {
  rmSync(path, { recursive: true, force: true });
}

// Restore a scoped JSON file's PES-owned keys, preserving every other key. A
// symlinked settings file is written through its target only when that target
// is inside the recorded anchor; a link elsewhere is the user's and stays.
function restoreJsonScope(entry, dryRun) {
  // Revalidate the anchor before either branch. A home replaced by a symlink
  // to another directory must not redirect a settings write outside the tree
  // the backup recorded, even when the leaf is a regular file.
  const { target: contained } = containedPath(entry);
  const stat = lstatSync(contained, { throwIfNoEntry: false });
  if (!stat) {
    if (entry.state.kind === "absent" || entry.scoped?.values.every(({ present }) => !present)) return { changed: false };
    if (dryRun) return { changed: true };
    // The installer created the settings file for PES keys and it has since
    // been removed; recreate only the keys PES owned.
    const data = {};
    applyScopedKeys(data, entry.scoped.values, entry.scope.keys);
    mkdirSync(dirname(contained), { recursive: true });
    const temp = `${contained}.pes-restore.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(temp, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
    if (entry.state.mode !== undefined && MODES) chmodSync(temp, entry.state.mode);
    renameSync(temp, contained);
    return { changed: true };
  }
  let file = contained;
  if (stat.isSymbolicLink()) {
    file = realpathSync(contained);
    const rel = relative(entry.anchorReal, file);
    if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      throw new Error(`${entry.path} links outside ${entry.anchorReal}; left unchanged`);
    }
    containedPath({ ...entry, path: file, rel });
  } else if (!stat.isFile()) {
    throw new Error(`${entry.path} is not a regular file; left unchanged`);
  }
  const text = readFileSync(file, "utf8");
  const current = readScoped(text, entry.scope.keys);
  if (current.invalid) throw new Error(`${entry.path} is not valid JSON; left unchanged`);
  if (sameScoped(current, entry.scoped)) return { changed: false };
  if (dryRun) return { changed: true };
  let data;
  try {
    data = text.trim() ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${entry.path} is not valid JSON; left unchanged`);
  }
  applyScopedKeys(data, entry.scoped.values, entry.scope.keys);
  // A file the installer created only for PES keys goes away when those keys
  // are all absent again, and no user key would be left behind.
  if (entry.state.kind === "absent" && !stat.isSymbolicLink() && Object.keys(data).length === 0) {
    rmSync(file, { force: true });
    return { changed: true };
  }
  const next = JSON.stringify(data, null, 2) + "\n";
  const temp = `${file}.pes-restore.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(temp, next, { flag: "wx" });
  const mode = statSync(file).mode & 0o777;
  if (mode) chmodSync(temp, mode);
  // Compare-and-swap: refuse to overwrite an edit that landed after the read.
  if (readFileSync(file, "utf8") !== text) {
    rmSync(temp, { force: true });
    throw new Error(`${entry.path} changed during the restore; left unchanged`);
  }
  renameSync(temp, file);
  return { changed: true };
}

// Put the managed paths back. Returns what it restored, removed, and left
// alone, plus a truthful `status` and `incomplete` when a path still differs.
function restoreBackupUnlocked({ dir, dryRun = false, pluginRoot, env, home, homes, paths }) {
  const manifest = loadBackup(dir);
  const allowed = env && home ? allowedPaths({ env, home, homes, paths, pluginRoot }) : paths ? allowedPaths({ paths, pluginRoot }) : undefined;
  validateManifest(manifest, { allowed });
  verifyBackup(dir, manifest);
  // A Kiro tree entry can be processed before its hook entry. Capture the
  // install record's hook hashes first so an older release hook still has
  // ownership evidence after the copy has been removed.
  const priorHooks = new Map();
  for (const entry of manifest.entries) {
    if (entry.rel !== join("hooks", "pes.json")) continue;
    const record = recordFor(join(entry.anchorReal ?? entry.anchor, "pes"));
    if (record) priorHooks.set(entry.path, [record.hooks].flat());
  }
  const restored = [];
  const removed = [];
  const preserved = [];
  const failed = [];
  manifest.entries.forEach((entry, index) => {
    const { path, tree, state, scope } = entry;
    const payload = join(dir, PAYLOAD, String(index));
    if (scope?.type === "json") {
      if (entryMatches(entry)) return;
      try {
        const result = restoreJsonScope(entry, dryRun);
        if (result.changed) restored.push(path);
      } catch (err) {
        if (dryRun) preserved.push({ path, reason: err.message });
        else failed.push({ path, error: err.message });
      }
      return;
    }
    if (scope?.type === "opaque") {
      if (equalState(readState(path), state)) return;
      if (state.kind === "file" && lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
        preserved.push({ path, reason: "provider-owned configuration; rerun the installer to restore its hook trust" });
      } else {
        preserved.push({ path, reason: "provider-owned configuration that changed after the backup" });
      }
      return;
    }
    let target;
    try {
      ({ target } = containedPath(entry));
    } catch (err) {
      failed.push({ path, error: err.message });
      return;
    }
    // Read the contained target, not the original path: a replaced ancestor is
    // refused before any bytes outside the recorded anchor are walked.
    const current = readState(target);
    if (equalState(current, state)) return;
    try {
      if (state.kind === "absent") {
        if (current.kind === "dir" ? !looksLikePes(target, current) : !singlePathOwned(entry, current, { pluginRoot, env, home, recordHooks: priorHooks.get(entry.path) })) {
          preserved.push({ path, reason: "created after the backup and not PES output" });
          return;
        }
        if (current.kind === "dir") {
          const record = recordFor(target);
          if (!dryRun) {
            const result = removePesTree(target, record, pluginRoot);
            removed.push(...result.removed.map((rel) => (rel === "." ? path : join(path, rel))));
            preserved.push(...result.preserved.map((rel) => ({ path: join(path, rel), reason: "user file or link the update did not write" })));
          } else {
            removed.push(path);
          }
          return;
        }
        if (!dryRun) removePath(target);
        removed.push(path);
        return;
      }
      if (tree) {
        if (state.kind !== "dir") throw new Error(`${path} has a different type than the backup records`);
        if (current.kind !== "dir") throw new Error(`${path} is no longer a directory; left unchanged`);
        if (realpathSync(target) !== resolve(join(entry.anchorReal, entry.rel))) {
          throw new Error(`${path} now resolves outside its recorded location; left unchanged`);
        }
        if (dryRun) {
          restored.push(path);
          return;
        }
        const result = restoreTree(target, state, current, payload, pluginRoot);
        restored.push(...result.restored.map((rel) => join(path, rel)));
        removed.push(...result.removed.map((rel) => join(path, rel)));
        preserved.push(...result.preserved.map((rel) => ({ path: join(path, rel), reason: "changed after the backup" })));
        return;
      }
      if (current.kind !== "absent" && !singlePathOwned(entry, current, { pluginRoot, env, home, recordHooks: priorHooks.get(entry.path) })) {
        preserved.push({ path, reason: "shared user state that changed after the backup" });
        return;
      }
      if (!dryRun) {
        if (state.kind === "symlink") {
          removePath(target);
          symlinkSync(state.target, target);
        } else if (state.kind === "file") {
          restoreFile(payload, target, state.mode);
        } else if (state.kind === "other") {
          throw new Error(`${path} is a special file; PES cannot restore it`);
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
    for (const entry of manifest.entries) {
      if (entryMatches(entry)) continue;
      if (covered(entry.path, preserved) || covered(entry.path, failed)) continue;
      incomplete.push(entry.path);
    }
  }
  const status = dryRun ? "DRY_RUN" : failed.length ? "FAILED" : preserved.length || incomplete.length ? "PARTIAL_PRESERVED" : "EXACT_RESTORED";
  return { dir, restored, removed, preserved, failed, incomplete, dryRun, status };
}

// Whether the current filesystem still matches what the backup recorded,
// including a scoped JSON file's PES-owned keys.
function entryMatches(entry) {
  const current = readState(entry.path);
  if (entry.scope?.type === "json") {
    if (current.kind === "absent") return entry.state.kind === "absent" || (entry.scoped?.values ?? []).every(({ present }) => !present);
    if (current.kind !== "file") return false;
    const scoped = readScoped(readFileSync(entry.path, "utf8"), entry.scope.keys);
    return sameScoped(scoped, entry.scoped);
  }
  return equalState(current, entry.state);
}

// Serialize with install and uninstall for every discovered home. Explicit
// `paths` without homes are direct module use and take no home lock.
const lockHomes = ({ env, home, homes }) => homes ?? (env && home ? discoverHomes({ env, home }).homes : []);

export function createBackup(args) {
  return withHomeLocks(lockHomes(args), () => createBackupUnlocked(args));
}

export function restoreBackup(args) {
  return withHomeLocks(lockHomes(args), () => restoreBackupUnlocked(args));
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
    lines.push(`  status: ${result.status}${result.status === "EXACT_RESTORED" ? " (every managed path matches the backup)" : ""}`);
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
  const result = restoreBackup({
    dir,
    dryRun: values["dry-run"],
    env,
    home,
    pluginRoot: values["plugin-root"] ?? join(ROOT, "plugins", "pes"),
  });
  const report = { command, dir, result };
  console.log(values.json ? JSON.stringify(report, null, 2) : render({ command: "restored", result }, home));
  process.exitCode = result.status === "EXACT_RESTORED" || result.status === "DRY_RUN" ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
