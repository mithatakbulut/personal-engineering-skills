// PES-authored uninstall handler: removes only verified PES-managed files and registrations
// without touching user-created configuration, model preferences, custom skills, or credentials.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, unlinkSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

import { check, hasCli, PLUGIN_ID, readJson } from "./common.mjs";
import { INSTALL_RECORD } from "../plugin.mjs";
import { sheetPath } from "./sheet.mjs";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const real = (path) => (existsSync(path) ? realpathSync(path) : resolve(path));
const inside = (path, dir) => path.startsWith(dir + sep);

function* walkFiles(dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) yield* walkFiles(join(dir, entry.name), join(prefix, entry.name));
    else yield join(prefix, entry.name);
  }
}

function isRealSubpath(root, rel) {
  let cur = root;
  const parts = rel.split(sep).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    cur = join(cur, parts[i]);
    const st = lstatSync(cur, { throwIfNoEntry: false });
    if (!st) return false;
    if (i < parts.length - 1 && (!st.isDirectory() || st.isSymbolicLink())) return false;
  }
  return true;
}

function isSymlinkTo(linkPath, expectedTarget) {
  const st = lstatSync(linkPath, { throwIfNoEntry: false });
  if (!st?.isSymbolicLink()) return false;
  const rawTarget = resolve(dirname(linkPath), readlinkSync(linkPath));
  if (rawTarget === resolve(expectedTarget)) return true;
  if (existsSync(linkPath) && existsSync(expectedTarget)) {
    return realpathSync(linkPath) === realpathSync(expectedTarget);
  }
  return false;
}

function isVerifiedOpenCodeSkillLink(linkPath, skillName, pluginRoot) {
  const st = lstatSync(linkPath, { throwIfNoEntry: false });
  if (!st?.isSymbolicLink()) return false;
  if (pluginRoot) return isSymlinkTo(linkPath, join(pluginRoot, "skills", skillName));
  return false;
}

function claudeInstalled(dir) {
  const path = join(dir, "plugins", "installed_plugins.json");
  if (!existsSync(path)) return false;
  try {
    const data = readJson(path);
    return Array.isArray(data.plugins?.[PLUGIN_ID]) && data.plugins[PLUGIN_ID].length > 0;
  } catch {
    return false;
  }
}

function codexInstalled(dir) {
  const cache = join(dir, "plugins", "cache", "pes", "pes");
  return existsSync(cache) && readdirSync(cache).some((n) => !n.startsWith("."));
}

// The CLI owns its plugin cache and keeps it after a plugin is removed. Name
// what remains instead of leaving it unreported, and never delete a cache the
// CLI might still be reading.
function cacheCheck(dir, cli, checks) {
  const cache = join(dir, "plugins", "cache", "pes");
  if (!existsSync(cache)) return;
  checks.push(check("cache", false, `${cache} remains, since ${cli} keeps its plugin cache after removal`, `delete ${cache} if you want the space back`, true));
}

function removeManagedFile(path, steps, checks, label = path) {
  try {
    rmSync(path, { recursive: true, force: true });
    steps.push(`removed ${label}`);
  } catch (err) {
    checks.push(check("uninstall", false, `failed to remove ${label}: ${err.message}`, `remove ${label} manually`));
  }
}

function uninstallKiro(target, steps, checks) {
  const homeReal = real(target.dir);
  const copy = join(homeReal, "pes");
  const copyStat = lstatSync(copy, { throwIfNoEntry: false });
  if (!copyStat) return;
  if (copyStat.isSymbolicLink() || !copyStat.isDirectory()) {
    checks.push(check("uninstall", false, `${copy} is not a PES-managed directory (symlink or non-directory preserved)`, `inspect ${copy} manually`, true));
    return;
  }
  const recordPath = join(copy, INSTALL_RECORD);

  let record;
  try {
    record = existsSync(recordPath) ? readJson(recordPath) : undefined;
  } catch (err) {
    checks.push(check("uninstall", false, `cannot read ${recordPath}: ${err.message}`, `inspect ${copy} manually`));
    return;
  }
  if (record?.installer !== "pes") {
    checks.push(check("uninstall", false, `${copy} is not PES-managed (missing valid ${INSTALL_RECORD})`, `inspect ${copy} manually`, true));
    return;
  }

  const skillsDir = join(target.dir, "skills");
  const copySkills = join(copy, "skills");
  if (existsSync(skillsDir)) {
    for (const name of readdirSync(skillsDir)) {
      const p = join(skillsDir, name);
      const st = lstatSync(p, { throwIfNoEntry: false });
      if (!st?.isSymbolicLink()) continue;
      const linked = resolve(dirname(p), readlinkSync(p));
      if (inside(linked, copySkills) || inside(real(p), real(copySkills))) {
        try {
          unlinkSync(p);
          steps.push(`unlinked ${p}`);
        } catch (err) {
          checks.push(check("uninstall", false, `failed to unlink ${p}: ${err.message}`, `unlink ${p} manually`));
        }
      }
    }
  }

  const hooksFile = join(target.dir, "hooks", "pes.json");
  const hookStat = lstatSync(hooksFile, { throwIfNoEntry: false });
  if (hookStat?.isFile()) {
    const knownHashes = [record.hooks].flat().filter(Boolean);
    if (knownHashes.includes(sha256(readFileSync(hooksFile)))) {
      removeManagedFile(hooksFile, steps, checks);
    } else {
      checks.push(check("hook", false, `preserved ${hooksFile} (hash does not match PES install record)`, `remove ${hooksFile} manually if unused`, true));
    }
  }

  if (!checks.some((c) => !c.ok && !c.warn)) {
    const listed = new Set([...(record.files ?? []), INSTALL_RECORD]);
    const extra = [...walkFiles(copy)].filter((f) => !listed.has(f));
    if (extra.length) {
      for (const rel of listed) {
        if (isRealSubpath(copy, rel)) {
          rmSync(join(copy, rel), { force: true });
        }
      }
      steps.push(`removed PES-managed files in ${copy}`);
      checks.push(check("uninstall", false, `preserved user-added files in ${copy}: ${extra.join(", ")}`, `inspect ${copy} manually`, true));
    } else {
      removeManagedFile(copy, steps, checks);
    }
  }
}

function uninstallAntigravity(target, steps, checks, pluginRoot) {
  const p = join(target.dir, "config", "plugins", "pes");
  const st = lstatSync(p, { throwIfNoEntry: false });
  if (!st) return;
  if (st.isSymbolicLink() || !st.isDirectory()) {
    checks.push(check("uninstall", false, `${p} is a symlink or non-directory; preserved`, `inspect ${p} manually`, true));
    return;
  }

  const recordPath = join(p, INSTALL_RECORD);
  let record;
  if (existsSync(recordPath)) {
    try {
      record = readJson(recordPath);
    } catch (err) {
      checks.push(check("uninstall", false, `cannot read ${recordPath}: ${err.message}`, `inspect ${p} manually`));
      return;
    }
  }

  if (record?.installer === "pes" && Array.isArray(record.files) && record.hashes) {
    const listed = new Set([...record.files, INSTALL_RECORD]);
    const preserved = [];
    for (const rel of walkFiles(p)) {
      if (!listed.has(rel)) {
        preserved.push(rel);
      } else if (rel !== INSTALL_RECORD && sha256(readFileSync(join(p, rel))) !== record.hashes[rel]) {
        preserved.push(rel);
      }
    }
    if (preserved.length === 0) {
      removeManagedFile(p, steps, checks);
      return;
    }
    for (const rel of listed) {
      if (rel !== INSTALL_RECORD && preserved.includes(rel)) continue;
      if (isRealSubpath(p, rel)) rmSync(join(p, rel), { force: true });
    }
    steps.push(`removed unmodified PES-managed files in ${p}`);
    checks.push(check("uninstall", false, `preserved user-added or modified files in ${p}: ${preserved.join(", ")}`, `inspect ${p} manually`, true));
    return;
  }

  // Legacy install without .pes-install.json: only remove files byte-identical to pluginRoot (never user-added or modified files).
  if (pluginRoot && existsSync(pluginRoot)) {
    const preserved = [];
    const removable = [];
    for (const rel of walkFiles(p)) {
      const src = join(pluginRoot, rel);
      const dst = join(p, rel);
      const isSameAsSource = existsSync(src) && lstatSync(src).isFile() && readFileSync(dst).equals(readFileSync(src));
      const isGeneratedHooks = rel === "hooks.json" && lstatSync(dst).isFile() && readFileSync(dst, "utf8").includes('"pes"');
      if (isSameAsSource || isGeneratedHooks) removable.push(rel);
      else preserved.push(rel);
    }
    if (preserved.length === 0 && removable.length > 0) {
      removeManagedFile(p, steps, checks);
      return;
    }
    for (const rel of removable) {
      if (isRealSubpath(p, rel)) rmSync(join(p, rel), { force: true });
    }
    if (removable.length) steps.push(`removed unmodified PES-managed files in ${p}`);
    if (preserved.length) {
      checks.push(check("uninstall", false, `preserved user-added or modified files in ${p}: ${preserved.join(", ")}`, `inspect ${p} manually`, true));
    }
    return;
  }

  checks.push(check("uninstall", false, `${p} has no verified PES install record; preserved`, `inspect ${p} manually`, true));
}

export async function uninstallPes({ env, home, homes, settings, secretChecks, version, source, pluginRoot }) {
  const sheet = sheetPath(env, home);
  const rows = [];

  for (const target of homes) {
    const steps = [];
    const checks = [];

    if (target.harness === "antigravity") {
      uninstallAntigravity(target, steps, checks, pluginRoot);
    } else if (target.harness === "claude") {
      if (claudeInstalled(target.dir)) {
        if (!hasCli(target.bin)) {
          checks.push(check("CLI", false, `${target.bin} not found, cannot uninstall ${PLUGIN_ID}`, `install Claude Code CLI or remove ${PLUGIN_ID} manually`));
        } else {
          try {
            execFileSync(target.bin, ["plugin", "uninstall", PLUGIN_ID], {
              env: { ...process.env, CLAUDE_CONFIG_DIR: target.dir },
              stdio: ["ignore", "pipe", "pipe"],
              encoding: "utf8",
            });
            steps.push(`uninstalled ${PLUGIN_ID}`);
          } catch (err) {
            const msg = (err.stderr || err.stdout || err.message || "").trim();
            checks.push(check("uninstall", false, `claude plugin uninstall ${PLUGIN_ID}: ${msg}`, `run CLAUDE_CONFIG_DIR=${target.dir} ${target.bin} plugin uninstall ${PLUGIN_ID}`));
          }
        }
      }
      const link = join(target.dir, "pes-models.md");
      if (isSymlinkTo(link, sheet)) {
        removeManagedFile(link, steps, checks);
      }
      cacheCheck(target.dir, "Claude Code", checks);
    } else if (target.harness === "codex") {
      if (codexInstalled(target.dir)) {
        if (!hasCli(target.bin)) {
          checks.push(check("CLI", false, `${target.bin} not found, cannot remove ${PLUGIN_ID}`, `install Codex CLI or remove ${PLUGIN_ID} manually`));
        } else {
          try {
            execFileSync(target.bin, ["plugin", "remove", PLUGIN_ID], {
              env: { ...process.env, CODEX_HOME: target.dir },
              stdio: ["ignore", "pipe", "pipe"],
              encoding: "utf8",
            });
            steps.push(`removed ${PLUGIN_ID}`);
          } catch (err) {
            const msg = (err.stderr || err.stdout || err.message || "").trim();
            checks.push(check("uninstall", false, `codex plugin remove ${PLUGIN_ID}: ${msg}`, `run CODEX_HOME=${target.dir} ${target.bin} plugin remove ${PLUGIN_ID}`));
          }
        }
      }
      const link = join(target.dir, "pes-models.md");
      if (isSymlinkTo(link, sheet)) {
        removeManagedFile(link, steps, checks);
      }
      cacheCheck(target.dir, "Codex", checks);
    } else if (target.harness === "kiro") {
      uninstallKiro(target, steps, checks);
    }

    rows.push({ harness: target.harness, dir: target.dir, from: target.from, steps, checks });
  }

  // OpenCode symlinks managed by PES (verify exact target, never match arbitrary "pes" substring)
  const opencodeSkills = join(env.XDG_CONFIG_HOME?.trim() || join(home, ".config"), "opencode", "skills");
  const opencodeSteps = [];
  const opencodeChecks = [];
  for (const s of ["pes-mode", "file-pr", "leaving-pr-comments", "babysit-pr"]) {
    const p = join(opencodeSkills, s);
    if (isVerifiedOpenCodeSkillLink(p, s, pluginRoot)) {
      removeManagedFile(p, opencodeSteps, opencodeChecks);
    }
  }

  // Preserve ~/.config/pes/ and user model preferences (models.md, policy.md, custom files)
  const sheetChecks = existsSync(sheet)
    ? [check("model sheet", true, `preserved ${sheet} and user configuration`)]
    : [];

  const allChecks = [...secretChecks, ...rows.flatMap((r) => r.checks), ...opencodeChecks, ...sheetChecks];
  const failed = allChecks.filter((c) => !c.ok && !c.warn).length;
  const warnings = allChecks.filter((c) => !c.ok && c.warn).length;

  return {
    command: "uninstall",
    version,
    source,
    settings: { ...settings, checks: secretChecks },
    homes: rows,
    opencode: { path: opencodeSkills, steps: opencodeSteps, checks: opencodeChecks },
    sheet: { path: sheet, steps: [], checks: sheetChecks },
    failed,
    warnings,
  };
}
