#!/usr/bin/env node
// Deterministic PES distribution validator (zero external dependencies).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const VERSION = readFileSync(join(ROOT, "VERSION"), "utf8").trim();
const PLUGIN_REL = "plugins/pes";
const PLUGIN = join(ROOT, PLUGIN_REL);
const LICENSE_REFS = PLUGIN_REL + "/skills/pes-mode/references/licenses";
const errors = [];

function requiredFile(rel) {
  if (!statSync(join(ROOT, rel), { throwIfNoEntry: false })?.isFile()) {
    errors.push("Missing required file: " + rel);
    return undefined;
  }
  return readFileSync(join(ROOT, rel));
}

const CORRUPTED_ATTRIBUTION = /Lauren Tan['’]s\s+(?:\[)?pes\b|Original pes\b|Christian Bager Bach Houmann['’]s pes\b|PES Maintainers\s*\(derived from|\bpes-claude\b|cursor\/plugins\/(?:(?:blob|tree)\/[^/\s]+\/)?pes\b|cursor\/plugins\/[^)\s]*\/02-pes-mode\.md|chhoumann\/pes\b|mithatakbulut\/personal-engineering-skills\/(?:blob|raw)\/[^/\s]+\/(?:NOTICE(?:-skills)?|CHANGES|SECURITY)\.md/i;

function checkAttribution(rel, text) {
  const corrupted = text.match(CORRUPTED_ATTRIBUTION);
  if (corrupted) errors.push(rel + ": corrupted upstream attribution or URL: " + corrupted[0]);
}

// 1. License & notice files
for (const file of ["LICENSE", "LICENSE-cursor-team-kit", "LICENSE-thermos", "LICENSE-tstack"]) {
  const source = file === "LICENSE-tstack" ? "vendor/tstack/LICENSE" : file;
  const expected = requiredFile(source);
  if (expected) checkAttribution(source, expected.toString("utf8"));
  for (const dir of [PLUGIN_REL, LICENSE_REFS]) {
    const rel = join(dir, file);
    const bytes = requiredFile(rel);
    if (bytes && expected && !bytes.equals(expected)) {
      errors.push(rel + ": license differs from " + source);
    }
  }
}

const notices = [
  "THIRD_PARTY_NOTICES.md",
  PLUGIN_REL + "/THIRD_PARTY_NOTICES.md",
  LICENSE_REFS + "/NOTICE.md",
];
for (const rel of ["CONTRIBUTING.md", "SECURITY.md", "CHANGELOG.md", "package.json"]) requiredFile(rel);
const lock = readFileSync(join(ROOT, "upstream.lock.yaml"), "utf8");
const pinnedCommits = Array.from(lock.matchAll(/^\s+commit:\s*([0-9a-f]{40})$/gm), ([, sha]) => sha);
const [, cursorCommit] = pinnedCommits;
const provenance = [
  ...pinnedCommits,
  ...["pstack", "cursor-team-kit", "thermos"].map((component) => "https://github.com/cursor/plugins/tree/" + cursorCommit + "/" + component),
  "chhoumann/t3-pstack",
  "michael-denyer/pstack-claude",
  "sergchil/jutsu/commit/da9442422c72cc99442c1ce3500d2f2485234a31",
  "t3dotgg/tstack",
  ...[95, 97, 153, 271, 277].map((pr) => "https://github.com/michael-denyer/pstack-claude/pull/" + pr),
  "plugins/pes/assets/pes-icon.png",
  "plugins/pes/assets/pstack-icon.prompt.txt",
];
const rootNotice = requiredFile(notices[0])?.toString("utf8");
for (const rel of notices) {
  const notice = rel === notices[0] ? rootNotice : requiredFile(rel)?.toString("utf8");
  if (notice === undefined) continue;
  if (rel === notices[0]) {
    for (const reference of provenance) {
      if (!notice.includes(reference)) errors.push(rel + ": missing provenance for " + reference);
    }
  } else if (rootNotice !== undefined && notice !== rootNotice.replaceAll("(vendor/tstack/LICENSE)", "(LICENSE-tstack)")) {
    errors.push(rel + ": notice differs from " + notices[0]);
  }
}

// Resolve links from the file that contains them, including packaged notices.
const markdown = ["README.md", PLUGIN_REL + "/README.md", ...notices];
const linkDestination = /(?:\]\([ \t]*|^[ \t]{0,3}\[[^\]\n]+\]:[ \t]*)(?:<([^>\n]+)>|((?:\\[()]|[^()\s]|\([^()\s]*\))+))/gm;
for (const rel of markdown) {
  const text = requiredFile(rel)?.toString("utf8");
  if (text === undefined) continue;
  checkAttribution(rel, text);
  for (const [, angle, bare] of text.matchAll(linkDestination)) {
    const target = angle ?? bare;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) continue;
    const path = decodeURIComponent(target.split(/[?#]/, 1)[0]).replace(/\\([()])/g, "$1");
    if (!existsSync(resolve(ROOT, dirname(rel), path))) errors.push(rel + ": broken link " + target);
  }
}

// 2. Manifest versions, distribution identity, and referenced paths
function checkManifestPath(rel, base, path, kind = "file") {
  const stat = typeof path === "string" && path
    ? statSync(resolve(base, path), { throwIfNoEntry: false })
    : undefined;
  if (!(kind === "directory" ? stat?.isDirectory() : stat?.isFile())) {
    errors.push(rel + ": missing " + kind + " " + path);
  }
}

for (const rel of [
  ".claude-plugin/marketplace.json",
  ".agents/plugins/marketplace.json",
  ...["claude", "codex", "antigravity"].map((host) => PLUGIN_REL + "/." + host + "-plugin/plugin.json"),
]) {
  const text = requiredFile(rel)?.toString("utf8");
  if (text === undefined) continue;
  checkAttribution(rel, text);
  const data = JSON.parse(text);
  if (data.plugins) {
    for (const plugin of data.plugins) {
      const source = typeof plugin.source === "string" ? plugin.source : plugin.source?.path;
      checkManifestPath(rel, ROOT, source, "directory");
      if (rel === ".claude-plugin/marketplace.json" && plugin.version !== VERSION) {
        errors.push(rel + ": version " + plugin.version + " != VERSION " + VERSION);
      }
    }
    if (rel === ".claude-plugin/marketplace.json" && data.owner?.name !== "PES Maintainers") {
      errors.push(rel + ": owner.name must identify PES Maintainers");
    }
    continue;
  }
  if (data.version !== VERSION) errors.push(rel + ": version " + data.version + " != VERSION " + VERSION);
  if (data.author?.name !== "PES Maintainers") errors.push(rel + ": author.name must identify PES Maintainers");
  if (rel.includes("/.codex-plugin/") && data.interface?.developerName !== "PES Maintainers") {
    errors.push(rel + ": interface.developerName must identify PES Maintainers");
  }
  for (const path of [
    data.icon, data.logo, data.composerIcon, data.interface?.icon, data.interface?.logo,
    data.interface?.composerIcon, ...(data.interface?.screenshots ?? []), ...(data.agents ?? []), data.hooks,
  ]) {
    if (path !== undefined) checkManifestPath(rel, PLUGIN, path);
  }
  if (data.skills !== undefined) checkManifestPath(rel, PLUGIN, data.skills, "directory");
}

for (const file of ["assets/pes-icon.png"]) {
  checkManifestPath(PLUGIN_REL, PLUGIN, file);
}
for (const file of ["hooks.json", "hooks/hooks.json", "hooks/codex-hooks.json"]) {
  const rel = join(PLUGIN_REL, file);
  const text = requiredFile(rel)?.toString("utf8");
  if (text === undefined) continue;
  for (const [, script] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s"\\]+)/g)) {
    checkManifestPath(rel, PLUGIN, script);
  }
}

const pstackGuide = "https://github.com/cursor/plugins/blob/main/pstack/docs/guide/";
for (const [file, expectedReferences] of [
  ["assets/pstack-icon.prompt.txt", ["pstack-claude"]],
  ["skills/pes-help/SKILL.md", [
    "01-setup.md", "02-poteto-mode.md", "06-verify-and-ship.md", "07-overnight.md",
    "08-principles.md", "09-make-it-yours.md", "10-recipes-and-pitfalls.md",
  ].map((page) => pstackGuide + page + ")")],
  ["skills/pes-mode/scripts/watch-pr/verdicts.test.ts", ["// Michael Denyer's watch-pr fixes from pstack-claude, carried by t3-pstack:"]],
]) {
  const rel = join(PLUGIN_REL, file);
  const text = requiredFile(rel)?.toString("utf8");
  if (text === undefined) continue;
  checkAttribution(rel, text);
  for (const expected of expectedReferences) {
    const found = file.endsWith("verdicts.test.ts") ? text.split(/\r?\n/, 1)[0] === expected : text.includes(expected);
    if (!found) errors.push(rel + ": missing upstream reference " + expected);
  }
}

// 3. Skill frontmatter & stale-branding check
const STALE = /\b(t3-pstack|poteto-mode|setup-pstack|poteto-help|poteto-agent|pstack-models\.md)\b/;
const skillsDir = join(PLUGIN, "skills");

// Playbooks referenced by the delivery path. If an upstream change deletes one,
// regeneration must fail here instead of silently shipping a broken route.
for (const playbook of [
  "opening-a-pr.md", "feature.md", "bug-fix.md", "visual-parity.md",
  "perf-issue.md", "refactoring.md", "autonomous-run.md", "autopilot-stack.md",
  "shipping.md", "babysit.md",
]) {
  requiredFile(PLUGIN_REL + "/skills/pes-mode/playbooks/" + playbook);
}
requiredFile(PLUGIN_REL + "/skills/pr-visual-evidence/scripts/evidence.mjs");
requiredFile(PLUGIN_REL + "/skills/pr-visual-evidence/scripts/evidence.test.mjs");
requiredFile(PLUGIN_REL + "/skills/supervised-browser/SKILL.md");
requiredFile(PLUGIN_REL + "/skills/deliberate/SKILL.md");
requiredFile(PLUGIN_REL + "/skills/principle-validate-before-building/SKILL.md");

const skills = readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

for (const name of skills) {
  const skillMd = join(skillsDir, name, "SKILL.md");
  if (!existsSync(skillMd)) {
    errors.push(`Missing SKILL.md for skill: ${name}`);
    continue;
  }
  const text = readFileSync(skillMd, "utf8");
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const fmName = fm?.[1].match(/^name:\s*(.+)$/m)?.[1]?.trim();
  if (fmName !== name) errors.push(`skills/${name}/SKILL.md: frontmatter name "${fmName}" != "${name}"`);
  const skillText = text.replace(/https?:\/\/[^\s<>"'`]+/g, "")
    .replace("PES builds on pstack and t3-pstack for T3 Code", "");
  if (STALE.test(skillText)) errors.push(`skills/${name}/SKILL.md: contains stale upstream identifier`);

  // Check ../<other>/SKILL.md relative links
  for (const m of text.matchAll(/\.\.\/([a-z0-9-]+)\/SKILL\.md/g)) {
    if (!existsSync(join(skillsDir, m[1], "SKILL.md"))) {
      errors.push(`skills/${name}/SKILL.md: broken link ../${m[1]}/SKILL.md`);
    }
  }
}

// 4. Hooks & agents stale-branding check
for (const rel of ["hooks/session-start.sh", "hooks/session-start-context.md", "agents/pes-agent.md"]) {
  const path = join(PLUGIN_REL, rel);
  const text = requiredFile(path)?.toString("utf8");
  if (text !== undefined && STALE.test(text)) errors.push(path + ": contains stale upstream identifier");
}


// 5. Shared distribution metadata. VERSION plus this canonical manifest decide
// the shared fields; each host keeps its own schema and host-only keys.
const canonical = JSON.parse(readFileSync(join(PLUGIN, ".claude-plugin/plugin.json"), "utf8"));
for (const host of ["claude", "codex", "antigravity"]) {
  const rel = `${PLUGIN_REL}/.${host}-plugin/plugin.json`;
  const data = JSON.parse(readFileSync(join(ROOT, rel), "utf8"));
  for (const key of ["name", "version", "description"]) {
    if (data[key] !== canonical[key]) errors.push(`${rel}: ${key} differs from the canonical manifest`);
  }
  if (data.author?.name !== canonical.author?.name || data.author?.url !== canonical.author?.url) {
    errors.push(`${rel}: author differs from the canonical manifest`);
  }
  if (data.homepage !== canonical.homepage || data.repository !== canonical.repository) {
    errors.push(`${rel}: repository metadata differs from the canonical manifest`);
  }
}

const pkgText = requiredFile("package.json")?.toString("utf8");
if (pkgText !== undefined) {
  let pkg;
  try {
    pkg = JSON.parse(pkgText);
  } catch {
    errors.push("package.json: invalid JSON");
  }
  if (pkg) {
    if (pkg.version !== VERSION) errors.push(`package.json: version ${pkg.version} != VERSION ${VERSION}`);
    const bin = pkg.bin?.pes;
    if (typeof bin !== "string" || !statSync(join(ROOT, bin), { throwIfNoEntry: false })?.isFile()) {
      errors.push("package.json: bin.pes must name an existing executable file");
    }
    for (const required of ["VERSION", "plugins/pes/", "tools/install.mjs", "tools/install/", ".claude-plugin/", ".agents/"]) {
      if (!Array.isArray(pkg.files) || !pkg.files.includes(required)) {
        errors.push(`package.json: files must include ${required}`);
      }
    }
  }
}

function markdownFiles(dir) {
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...markdownFiles(rel));
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(rel);
  }
  return out;
}

const currentDocs = new Set([
  "CONTRIBUTING.md",
  "SECURITY.md",
  "CHANGELOG.md",
  ...markdownFiles("docs"),
  ...markdownFiles("config"),
]);
for (const rel of currentDocs) {
  const text = requiredFile(rel)?.toString("utf8");
  if (text === undefined) continue;
  for (const [, angle, bare] of text.matchAll(linkDestination)) {
    const target = angle ?? bare;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) continue;
    const path = decodeURIComponent(target.split(/[?#]/, 1)[0]).replace(/\\([()])/g, "$1");
    if (!existsSync(resolve(ROOT, dirname(rel), path))) errors.push(`${rel}: broken link ${target}`);
  }
}

const PERSONAL_PATH =
  /(?:^|[\s"'`([{=])((?:\/Users\/[A-Za-z0-9._-]+|\/home\/[A-Za-z0-9._-]+|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+))/;
const privacyFiles = new Set([
  "README.md",
  ...notices,
  PLUGIN_REL + "/README.md",
  ...markdownFiles(PLUGIN_REL),
  ...currentDocs,
]);
for (const rel of privacyFiles) {
  const text = requiredFile(rel)?.toString("utf8");
  const found = text?.match(PERSONAL_PATH);
  if (found) errors.push(`${rel}: personal absolute path ${found[1]}`);
}

// Package boundary: a maintainer checkout's dependencies never ship.
for (const entry of readdirSync(PLUGIN, { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory() && (entry.name === "node_modules" || entry.name === ".git")) {
    const where = relative(PLUGIN, entry.parentPath ?? PLUGIN);
    errors.push("Unexpected shipped directory: " + join(PLUGIN_REL, where, entry.name));
  }
}

if (errors.length) {
  console.error("PES validation FAILED:\n" + errors.map((e) => `  - ${e}`).join("\n"));
  process.exit(1);
}
console.log(`PES validation PASSED: ${skills.length} skills, version ${VERSION}, zero stale identifiers, broken links, or personal paths.`);
