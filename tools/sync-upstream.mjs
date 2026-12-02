#!/usr/bin/env node
// Maintainer-only upstream sync & deterministic PES transform.
// Usage:
//   node tools/sync-upstream.mjs --t3-pstack <dir> --tstack <dir> [--allow-unpinned]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const ROOT = resolve(import.meta.dirname, "..");
const VERSION = readFileSync(join(ROOT, "VERSION"), "utf8").trim();
const LOCK_TEXT = readFileSync(join(ROOT, "upstream.lock.yaml"), "utf8");

const TEXT_EXTS = new Set([".md", ".mjs", ".js", ".ts", ".json", ".sh", ".ps1", ".yaml", ".yml", ".txt", ""]);

function expectedSha(section, key = "commit") {
  const block = LOCK_TEXT.split(`${section}:`)[1];
  if (!block) throw new Error(`Missing ${section} in upstream.lock.yaml`);
  const m = block.match(new RegExp(`^\\s+${key}:\\s*([0-9a-f]{40})`, "m"));
  if (!m) throw new Error(`Missing ${key} for ${section} in upstream.lock.yaml`);
  return m[1];
}

function verifyCheckout(dir, expected, allowUnpinned, name) {
  if (!existsSync(dir)) throw new Error(`${name} directory not found: ${dir}`);
  const actual = execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (!allowUnpinned && actual !== expected) {
    throw new Error(`${name} HEAD ${actual} != pinned ${expected} (pass --allow-unpinned to override)`);
  }
  return actual;
}

function transformText(text, relPath) {
  let out = text;

  // 1. Specific identifiers & paths first
  out = out.replace(/chhoumann\/t3-pstack/g, "mithatakbulut/personal-engineering-skills");
  out = out.replace(/https:\/\/github\.com\/chhoumann\b/g, "https://github.com/mithatakbulut");
  out = out.replace(/Christian Bager Bach Houmann/g, "PES Maintainers (derived from Christian Bager Bach Houmann's t3-pstack)");
  out = out.replace(/t3-pstack-models\.md/g, "pes-models.md");
  out = out.replace(/\.t3-pstack-install\.json/g, ".pes-install.json");
  out = out.replace(/t3-pstack@t3-pstack/g, "pes@pes");
  out = out.replace(/plugins\/pstack/g, "plugins/pes");
  out = out.replace(/t3-pstack/g, "pes");

  // 2. Renamed skills & agent
  out = out.replace(/poteto-mode/g, "pes-mode");
  out = out.replace(/Poteto [Mm]ode/g, "PES Mode");
  out = out.replace(/poteto's agent style/g, "PES agent style");
  out = out.replace(/Use for poteto,/g, "Use for PES,");
  out = out.replace(/setup-pstack/g, "pes-setup");
  out = out.replace(/Setup pstack/g, "PES Setup");
  out = out.replace(/poteto-help/g, "pes-help");
  out = out.replace(/poteto-agent/g, "pes-agent");
  out = out.replace(/pstack-models\.md/g, "pes-models.md");
  out = out.replace(/pstack/g, "pes");

  // Installer local-checkout default + uninstall subcommand (PES-authored)
  if (relPath === "tools/install.mjs") {
    out = out.replace(
      'const origin = npxOrigin(packageRoot) ?? HOME_REPO;',
      'const origin = npxOrigin(packageRoot) ?? (existsSync(join(packageRoot, "plugins", "pes")) ? packageRoot : HOME_REPO);',
    );
    out = out.replace(
      '<install|update|doctor>',
      '<install|update|doctor|uninstall>',
    );
    out = out.replace(
      '!["install", "update", "doctor"].includes(command)',
      '!["install", "update", "doctor", "uninstall"].includes(command)',
    );
    out = out.replace(
      '  const report = { command, version: facts.version, source: source.arg, settings: { ...settings, checks: secretChecks }, homes: [] };',
      `  if (command === "uninstall") {
    const { uninstallPes } = await import("./install/uninstall.mjs");
    return { report: await uninstallPes({ env, home, homes, settings, secretChecks, version: facts.version, source: source.arg }), json: values.json };
  }
  const report = { command, version: facts.version, source: source.arg, settings: { ...settings, checks: secretChecks }, homes: [] };`,
    );
  }

  // 3. Version pins in manifests
  if (relPath.endsWith("plugin.json") || relPath.endsWith("marketplace.json")) {
    out = out.replace(/"version":\s*"[0-9]+\.[0-9]+\.[0-9]+[^"]*"/g, `"version": "${VERSION}"`);
  }

  return out;
}

function copyAndTransformTree(srcDir, dstDir, relPrefix = "") {
  mkdirSync(dstDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const src = join(srcDir, entry.name);
    let dstName = entry.name;
    if (relPrefix === "skills" && entry.isDirectory()) {
      if (dstName === "poteto-mode") dstName = "pes-mode";
      else if (dstName === "setup-pstack") dstName = "pes-setup";
      else if (dstName === "poteto-help") dstName = "pes-help";
    } else if (relPrefix === "agents" && dstName === "poteto-agent.md") {
      dstName = "pes-agent.md";
    }
    const dst = join(dstDir, dstName);
    const rel = relPrefix ? `${relPrefix}/${dstName}` : dstName;

    if (entry.isDirectory()) {
      copyAndTransformTree(src, dst, rel);
    } else if (entry.isFile()) {
      const ext = extname(entry.name);
      const mode = statSync(src).mode;
      if (TEXT_EXTS.has(ext)) {
        const content = readFileSync(src, "utf8");
        writeFileSync(dst, transformText(content, rel), { mode });
      } else {
        cpSync(src, dst);
      }
    }
  }
}

const { values } = parseArgs({
  options: {
    "t3-pstack": { type: "string" },
    tstack: { type: "string" },
    "allow-unpinned": { type: "boolean", default: false },
  },
});

if (!values["t3-pstack"] || !values.tstack) {
  console.error("Usage: node tools/sync-upstream.mjs --t3-pstack <dir> --tstack <dir> [--allow-unpinned]");
  process.exit(2);
}

const t3PstackDir = resolve(values["t3-pstack"]);
const tstackDir = resolve(values.tstack);

const t3Sha = verifyCheckout(t3PstackDir, expectedSha("primary_port"), values["allow-unpinned"], "t3-pstack");
const tstackSha = verifyCheckout(tstackDir, expectedSha("complementary_skills"), values["allow-unpinned"], "tstack");

// Rebuild plugins/pes cleanly
const pluginDst = join(ROOT, "plugins", "pes");
rmSync(pluginDst, { recursive: true, force: true });
copyAndTransformTree(join(t3PstackDir, "plugins", "pstack"), pluginDst);

// Bundle approved tstack subset inside plugins/pes/skills so plugin is 100% self-contained
for (const skill of ["file-pr", "leaving-pr-comments", "babysit-pr"]) {
  const src = join(tstackDir, "skills", skill);
  if (!existsSync(src)) throw new Error(`Missing tstack skill: ${src}`);
  copyAndTransformTree(src, join(pluginDst, "skills", skill), `skills/${skill}`);
}

// Preserve license & third-party notices inside plugins/pes as well
for (const file of ["LICENSE", "LICENSE-cursor-team-kit", "LICENSE-thermos", "THIRD_PARTY_NOTICES.md"]) {
  if (existsSync(join(ROOT, file))) cpSync(join(ROOT, file), join(pluginDst, file));
}

// Marketplace manifests
for (const rel of [".claude-plugin/marketplace.json", ".agents/plugins/marketplace.json"]) {
  const src = join(t3PstackDir, rel);
  const dst = join(ROOT, rel);
  mkdirSync(join(dst, ".."), { recursive: true });
  writeFileSync(dst, transformText(readFileSync(src, "utf8"), rel));
}

// Installer tools (preserve tools/sync-upstream.mjs, tools/validate-pes.mjs, tools/install/opencode.mjs)
const toolsDst = join(ROOT, "tools");
copyAndTransformTree(join(t3PstackDir, "tools", "install"), join(toolsDst, "install"), "tools/install");
for (const f of ["install.mjs", "plugin.mjs"]) {
  const src = join(t3PstackDir, "tools", f);
  const mode = statSync(src).mode;
  writeFileSync(join(toolsDst, f), transformText(readFileSync(src, "utf8"), `tools/${f}`), { mode });
}

// Recompute frozen-hooks.json hashes for the transformed PES hooks
const hookDigest = (text) => createHash("sha256").update(JSON.stringify(JSON.parse(text))).digest("hex");
const frozen = {
  "plugins/pes/hooks/hooks.json": {
    sha256: hookDigest(readFileSync(join(pluginDst, "hooks", "hooks.json"), "utf8")),
    changedIn: VERSION,
  },
  "plugins/pes/hooks/codex-hooks.json": {
    sha256: hookDigest(readFileSync(join(pluginDst, "hooks", "codex-hooks.json"), "utf8")),
    changedIn: VERSION,
  },
};
writeFileSync(join(toolsDst, "frozen-hooks.json"), JSON.stringify(frozen, null, 2) + "\n");

console.log(`Synced PES ${VERSION} from t3-pstack@${t3Sha.slice(0, 8)} + tstack@${tstackSha.slice(0, 8)}`);
