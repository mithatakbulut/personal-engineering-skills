#!/usr/bin/env node
// Deterministic CI change detection for PES.
//
// The selector maps the files a pull request changes to the verification jobs
// that must run. It is dependency-free and fail-closed: any path or event it
// cannot classify selects full CI, and a malformed or incomplete git diff
// exits non-zero instead of guessing.

import { appendFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const CORE = "core";
export const UPSTREAM = "upstream";
export const STATECHART = "statechart";
export const WATCH_PR = "watch-pr";
export const MACOS = "macos";
export const WINDOWS = "windows";

// The job IDs that can be selected. `core` is always selected; the others are
// targeted. Keep the order stable so logs and the required-job list are easy
// to compare across runs.
export const ALL_JOBS = [CORE, UPSTREAM, STATECHART, WATCH_PR, MACOS, WINDOWS];

// Keep this list in step with PRESERVED_FILES in tools/sync-upstream.mjs.
// changes.test.mjs asserts equality. Preserved files are PES-owned, so editing
// one cannot make upstream regeneration drift; they do not need the network
// regeneration job.
export const PRESERVED_FILES = [
  "plugins/pes/README.md",
  "plugins/pes/assets/pes-icon.png",
  "plugins/pes/skills/fix-merge-conflicts/SKILL.md",
  "plugins/pes/skills/deliberate/SKILL.md",
  "plugins/pes/skills/principle-validate-before-building/SKILL.md",

  "plugins/pes/skills/pes-mode/playbooks/autopilot-stack.md",
  "plugins/pes/skills/pes-mode/scripts/live-progress/progress.mjs",
  "plugins/pes/skills/pes-mode/scripts/live-progress/progress.test.mjs",
  "plugins/pes/skills/pes-mode/scripts/live-progress/README.md",
  "plugins/pes/skills/supervised-browser/SKILL.md",
  "plugins/pes/skills/pes-mode/playbooks/audit.md",
  "plugins/pes/skills/pes-setup/scripts/save-sheet.mjs",
  "plugins/pes/skills/pes-setup/scripts/save-sheet.test.mjs",
  "plugins/pes/skills/pes-setup/scripts/t3-sheet.mjs",
  "plugins/pes/skills/pr-visual-evidence/SKILL.md",
  "plugins/pes/skills/pr-visual-evidence/references/playwright-capture.md",
  "plugins/pes/skills/pr-visual-evidence/scripts/evidence.mjs",
  "plugins/pes/skills/pr-visual-evidence/scripts/evidence.test.mjs",
  "tools/install/antigravity.mjs",
  "tools/install/claude.mjs",
  "tools/install/kiro.mjs",
];

// CI infrastructure and shared critical components. A change here invalidates
// the selection model itself or the scripts every suite trusts.
const FULL_PATTERNS = [
  /^\.github\//,
  /^tools\/ci\//,
  /^tools\/(?:validate-pes|test-hardening|sync-upstream|verify-upstream)\.mjs$/,
  /^upstream\.lock\.yaml$/,
  /^VERSION$/,
  /^(?:package\.json|package-lock\.json|\.nvmrc|\.node-version)$/,
];

// Prose and licence text. These still need core distribution validation, but
// they cannot change Node 20/22 runtime compatibility.
const DOC_PATTERNS = [
  /^docs\//,
  /\.md$/i,
  /(?:^|\/)LICENSE(?:$|[-.])/,
];

// Paths that are known to the repository but do not select a suite beyond
// core. Anything outside every known list is unclassified and runs full CI.
const CORE_ONLY_PATTERNS = [
  /^\.gitignore$/,
  /^\.gitattributes$/,
  /^\.editorconfig$/,
  /^config\//,
  /^docs\//,
  /^README\.md$/,
  /^THIRD_PARTY_NOTICES\.md$/,
  /(?:^|\/)LICENSE(?:$|[-.])/,
];

// Inputs to the pinned upstream regeneration and the managed distribution.
// A change here means the committed managed output may no longer reproduce
// from the pinned upstream revisions.
const UPSTREAM_PATTERNS = [
  /^plugins\/pes\//,
  /^tools\/install(?:\/|\.mjs$)/,
  /^tools\/(?:plugin\.mjs|frozen-hooks\.json)$/,
  /^tools\/fixtures\//,
  /^(?:upstream\.lock\.yaml|vendor\/|\.claude-plugin\/|\.agents\/)/,
  /^(?:THIRD_PARTY_NOTICES\.md|LICENSE(?:$|[-.]))/,
];

const STATECHART_PATTERNS = [
  /^plugins\/pes\/skills\/statechart\//,
  /^tests\/statechart\//,
];

const WATCH_PR_PATTERNS = [
  /^plugins\/pes\/skills\/pes-mode\/scripts\/watch-pr\//,
  /^plugins\/pes\/skills\/pes-mode\/scripts\/(?:package\.json|bun\.lock)$/,
];

// macOS runs the installer and POSIX hook compatibility suites. Text files
// such as session-start-context.md stay in core; the platform job only earns
// its cost when executable platform code changes.
const MACOS_PATTERNS = [
  /^tools\/install(?:\/|\.mjs$)/,
  /^tools\/(?:backup|plugin)\.mjs$/,
  /^tools\/frozen-hooks\.json$/,
  /^plugins\/pes\/hooks\/(?:hooks\.json|session-start\.sh|codex-hooks\.json|session-start-context\.md)$/,
  /^plugins\/pes\/hooks\.json$/,
  /^plugins\/pes\/skills\/pes-setup\/scripts\//,
];

// Windows runs the PowerShell hook adapter and the Windows-specific installer
// branches. The Unix hook and hooks.json do not select it.
const WINDOWS_PATTERNS = [
  /^tools\/install(?:\/|\.mjs$)/,
  /^tools\/(?:test-windows\.ps1|plugin\.mjs|frozen-hooks\.json)$/,
  /^plugins\/pes\/hooks\/(?:codex-hooks\.json|session-start\.ps1|session-start-context\.md)$/,
  /^\.claude-plugin\/marketplace\.json$/,
  /^plugins\/pes\/\.(?:claude|codex|antigravity)-plugin\/plugin\.json$/,
];

// Extensions whose changes can affect Node 20/22 compatibility. Shell and
// PowerShell changes are covered by the platform jobs instead.
const CODE_PATTERNS = [
  /\.(?:mjs|cjs|js|ts|mts|cts|json|ya?ml)$/i,
  /(?:^|\/)bun\.lock$/,
  /^VERSION$/,
];

const matches = (patterns, path) => patterns.some((pattern) => pattern.test(path));
const preserved = new Set(PRESERVED_FILES);

export function classifyPath(path) {
  if (matches(FULL_PATTERNS, path)) {
    return { full: true, known: true, doc: false, suites: new Set() };
  }

  const doc = matches(DOC_PATTERNS, path);
  const suites = new Set();

  if (!preserved.has(path) && matches(UPSTREAM_PATTERNS, path)) suites.add(UPSTREAM);
  if (matches(STATECHART_PATTERNS, path)) suites.add(STATECHART);
  if (matches(WATCH_PR_PATTERNS, path)) suites.add(WATCH_PR);
  if (matches(MACOS_PATTERNS, path)) suites.add(MACOS);
  if (matches(WINDOWS_PATTERNS, path)) suites.add(WINDOWS);

  const known =
    doc ||
    preserved.has(path) ||
    matches(CORE_ONLY_PATTERNS, path) ||
    suites.size > 0;

  return { full: false, known, doc, suites };
}

// Parse `git diff --name-status -z -M` output. Renames and copies name both
// the old and new path, so deleting or moving a test still selects its suite.
export function parseNameStatus(text) {
  const tokens = String(text).split("\0");
  const files = new Set();
  let index = 0;

  while (index < tokens.length) {
    const status = tokens[index++];
    if (status === "") continue;
    // X (unknown) and B (broken pair) are fail-closed, not guessed at.
    if (!/^[ACDMRTU]\d*$/.test(status)) {
      throw new Error(`unexpected git diff status token: ${JSON.stringify(status)}`);
    }
    const pathCount = /^[RC]/.test(status) ? 2 : 1;
    for (let count = 0; count < pathCount; count++) {
      const path = tokens[index++];
      if (path === undefined || path === "") {
        throw new Error(`truncated git diff entry for status ${status}`);
      }
      files.add(path);
    }
  }

  return [...files].sort();
}

export function collectChangedFiles({ base, head, run = execFileSync } = {}) {
  if (!base || !head) {
    throw new Error("base and head are required for pull_request change detection");
  }

  const exists = (sha) => {
    try {
      run("git", ["cat-file", "-e", `${sha}^{commit}`], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  };

  // Fail closed rather than diffing against a commit that a shallow checkout
  // did not fetch: that would quietly under-select verification.
  if (!exists(base) || !exists(head)) {
    throw new Error(`missing commit object (base=${base}, head=${head}); fetch full history`);
  }

  const output = run(
    "git",
    ["diff", "--name-status", "-z", "-M", `${base}...${head}`],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  return parseNameStatus(output);
}

function fullResult(reason, files, unknown = []) {
  return {
    mode: "full",
    reason: `full CI: ${reason}`,
    changedFiles: files.length,
    unknown,
    nodeMatrix: ["20", "22"],
    selectedSuites: [...ALL_JOBS],
    requiredJobs: [...ALL_JOBS],
  };
}

function targetedReason(selected, nodeMatrix, onlyDocs) {
  const extras = selected.filter((job) => job !== CORE);
  const scope = extras.length
    ? `targeted: ${extras.join(", ")}`
    : onlyDocs
      ? "documentation-only: core verification"
      : "core verification only";
  return `${scope}; Node ${nodeMatrix.join(" and ")}`;
}

export function selectSuites(paths, { event = "pull_request" } = {}) {
  const files = [...new Set(paths.map(String))].sort();

  if (event !== "pull_request") {
    return fullResult(`event ${event} always runs the complete matrix`, files);
  }
  if (files.length === 0) {
    return fullResult("empty change set is ambiguous", files);
  }

  const suites = new Set();
  const unknown = [];
  const fullReasons = [];
  let code = false;
  let onlyDocs = true;

  for (const file of files) {
    const classified = classifyPath(file);
    if (classified.full) {
      fullReasons.push(file);
      continue;
    }
    if (!classified.known) {
      unknown.push(file);
      continue;
    }
    for (const suite of classified.suites) suites.add(suite);
    if (!classified.doc) onlyDocs = false;
    if (matches(CODE_PATTERNS, file)) code = true;
  }

  if (fullReasons.length) {
    return fullResult(
      `CI infrastructure or a shared critical component changed: ${fullReasons.join(", ")}`,
      files,
      unknown,
    );
  }
  if (unknown.length) {
    return fullResult(`unclassified path(s): ${unknown.join(", ")}`, files, unknown);
  }

  const selected = ALL_JOBS.filter((job) => job === CORE || suites.has(job));
  const nodeMatrix = code ? ["20", "22"] : ["20"];
  return {
    mode: "targeted",
    reason: targetedReason(selected, nodeMatrix, onlyDocs),
    changedFiles: files.length,
    unknown: [],
    nodeMatrix,
    selectedSuites: selected,
    requiredJobs: selected,
  };
}

const USAGE = `Usage: node tools/ci/changes.mjs [options]

  --event <name>        GitHub event name (default: pull_request)
  --base <sha>          pull_request base SHA
  --head <sha>          pull_request head SHA
  --files <a,b>         Local projection from comma-separated paths
  --files-from <path>   Local projection from newline-separated paths ('-' = stdin)
  --github-output <f>   Append GitHub Actions outputs instead of printing JSON
  --help                Show this help

A pull_request run with no --files/--files-from reads a git diff. Every other
event runs the full matrix. Unknown paths and malformed diffs fail closed.`;

function main(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      allowPositionals: false,
      options: {
        event: { type: "string", default: "pull_request" },
        base: { type: "string" },
        head: { type: "string" },
        files: { type: "string" },
        "files-from": { type: "string" },
        "github-output": { type: "string" },
        help: { type: "boolean", default: false },
      },
    }));
  } catch (error) {
    console.error(`Change detection failed: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  if (values.help) {
    console.log(USAGE);
    return;
  }

  let files;
  try {
    if (values.files !== undefined) {
      files = values.files.split(",").map((path) => path.trim()).filter(Boolean);
    } else if (values["files-from"] !== undefined) {
      const source = values["files-from"] === "-" ? 0 : values["files-from"];
      files = readFileSync(source, "utf8").split(/\r?\n/).filter(Boolean);
    } else if (values.event === "pull_request") {
      files = collectChangedFiles({ base: values.base, head: values.head });
    } else {
      files = [];
    }
  } catch (error) {
    console.error(`Change detection failed: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const result = selectSuites(files, { event: values.event });
  console.log(
    `Change detection: ${result.mode} mode; ${result.changedFiles} file(s); required jobs: ${result.requiredJobs.join(", ")}`,
  );
  console.log(`Reason: ${result.reason}`);
  for (const file of files) console.log(`  ${file}`);

  if (values["github-output"]) {
    const outputs = {
      mode: result.mode,
      reason: result.reason,
      changed_files: String(result.changedFiles),
      unknown: JSON.stringify(result.unknown),
      node_matrix: JSON.stringify(result.nodeMatrix),
      selected_suites: JSON.stringify(result.selectedSuites),
      required_jobs: JSON.stringify(result.requiredJobs),
    };
    const lines = Object.entries(outputs)
      .map(([key, value]) => `${key}=${String(value).replace(/\r?\n/g, " ")}`)
      .join("\n");
    appendFileSync(values["github-output"], lines + "\n");
  } else {
    console.log(JSON.stringify(result, null, 2));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
