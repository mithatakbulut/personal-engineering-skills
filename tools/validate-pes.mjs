#!/usr/bin/env node
// Deterministic PES distribution validator (zero external dependencies).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const VERSION = readFileSync(join(ROOT, "VERSION"), "utf8").trim();
const PLUGIN = join(ROOT, "plugins", "pes");
const errors = [];

// 1. License & notice files
for (const f of ["LICENSE", "LICENSE-cursor-team-kit", "LICENSE-thermos", "THIRD_PARTY_NOTICES.md", "vendor/tstack/LICENSE"]) {
  if (!existsSync(join(ROOT, f))) errors.push(`Missing required license/notice file: ${f}`);
}

// 2. Version parity across manifests
const versionFiles = [
  ".claude-plugin/marketplace.json",
  "plugins/pes/.claude-plugin/plugin.json",
  "plugins/pes/.codex-plugin/plugin.json",
  "plugins/pes/.antigravity-plugin/plugin.json",
];
for (const rel of versionFiles) {
  const data = JSON.parse(readFileSync(join(ROOT, rel), "utf8"));
  const v = data.version ?? data.plugins?.[0]?.version;
  if (v !== VERSION) errors.push(`${rel}: version ${v} != VERSION ${VERSION}`);
}

// 3. Skill frontmatter & stale-branding check
const STALE = /\b(t3-pstack|poteto-mode|setup-pstack|poteto-help|poteto-agent|pstack-models\.md)\b/;
const skillsDir = join(PLUGIN, "skills");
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
  if (STALE.test(text)) errors.push(`skills/${name}/SKILL.md: contains stale upstream identifier`);

  // Check ../<other>/SKILL.md relative links
  for (const m of text.matchAll(/\.\.\/([a-z0-9-]+)\/SKILL\.md/g)) {
    if (!existsSync(join(skillsDir, m[1], "SKILL.md"))) {
      errors.push(`skills/${name}/SKILL.md: broken link ../${m[1]}/SKILL.md`);
    }
  }
}

// 4. Hooks & agents stale-branding check
for (const rel of ["hooks/session-start.sh", "hooks/session-start-context.md", "agents/pes-agent.md"]) {
  const text = readFileSync(join(PLUGIN, rel), "utf8");
  if (STALE.test(text)) errors.push(`plugins/pes/${rel}: contains stale upstream identifier`);
}

if (errors.length) {
  console.error("PES validation FAILED:\n" + errors.map((e) => `  - ${e}`).join("\n"));
  process.exit(1);
}
console.log(`PES validation PASSED: ${skills.length} skills, version ${VERSION}, zero stale identifiers or broken links.`);
