// Antigravity: T3 starts each antigravity instance on Antigravity CLI 1.5.0 or
// newer as `<cli> acp --gemini-dir <profile>`, where the profile is <T3 userdata>/providers/antigravity/<the
// SHA-256 of the instance ID> (apps/server antigravityAuthSupport.ts), and agy
// discovers a plugin at <profile>/config/plugins/<dir>. `agy plugin install`
// writes ~/.gemini whatever GEMINI_HOME says, so the installer copies the
// plugin tree into each profile itself. The older ACP runtime (1.4.x) that
// earlier T3 releases installed loads no plugins or session-start hooks.
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { check, pluginIntact, readJson, tempBeside } from "./common.mjs";
import { INSTALL_RECORD } from "../plugin.mjs";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

function* walkFiles(dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) yield* walkFiles(join(dir, entry.name), join(prefix, entry.name));
    else yield join(prefix, entry.name);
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
// config.json wins over the manifest wherever it has an entry, and the
// manifest ships the plugin on.
const enabled = (home) => {
  const config = join(home.dir, "config", "config.json");
  return !existsSync(config) || readJson(config).plugins?.[DIR]?.enabled !== false;
};

export function installAntigravity(home, { pluginRoot, version, skills, platform = process.platform }) {
  const path = installPath(home);
  const before = installedVersion(path);
  if (before === version && intact(path, { pluginRoot, skills, platform })) return [];
  // T3 creates the profile private, and keeps it so when it starts the instance.
  mkdirSync(home.dir, { recursive: true, mode: 0o700 });
  mkdirSync(dirname(path), { recursive: true });
  // A whole tree swapped in by rename, so a session never loads half a plugin
  // and files a release dropped do not linger.
  const fresh = tempBeside(path);
  let old;
  try {
    cpSync(pluginRoot, fresh, { recursive: true });
    writeFileSync(join(fresh, "hooks.json"), hooksFile(platform));
    writeAntigravityRecord(fresh, version);
    old = existsSync(path) ? tempBeside(path) : undefined;
    if (old) renameSync(path, old);
    renameSync(fresh, path);
  } catch (err) {
    // Rollback: remove our failed temp dir first; restore old only if path did not fail due to a concurrent occupant.
    rmSync(fresh, { recursive: true, force: true });
    const occupied = err?.code === "ENOTEMPTY" || err?.code === "EEXIST" || err?.code === "EISDIR";
    if (!occupied && old && existsSync(old) && !lstatSync(path, { throwIfNoEntry: false })) {
      renameSync(old, path);
    }
    throw err;
  }
  if (old) rmSync(old, { recursive: true, force: true });
  return [before === undefined ? `installed ${version}` : before === version ? `reinstalled ${version}, whose files were missing or changed` : `updated ${before} to ${version}`];
}

export function doctorAntigravity(home, { pluginRoot, version, skills, hint, platform = process.platform }) {
  const path = installPath(home);
  const installed = installedVersion(path);
  const whole = intact(path, { pluginRoot, skills, platform });
  const on = enabled(home);
  return [
    check(
      "installed",
      installed === version && whole,
      !installed ? "not installed" : installed !== version ? `${installed}, expected ${version}` : whole ? installed : `${installed}, but its files at ${path} are missing or changed`,
      hint,
    ),
    check("enabled", on, on ? "yes" : `no, ${join(home.dir, "config", "config.json")} turns it off`, `turn pes on in that file's "plugins" map`),
  ];
}
