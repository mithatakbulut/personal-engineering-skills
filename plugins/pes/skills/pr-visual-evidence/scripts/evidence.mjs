#!/usr/bin/env node
// PR evidence manifest, renderer, capability probe, and publisher.
// Zero dependencies. The mounted evidence directory is private and lives
// outside the repository; media is uploaded through `gh --attach` only.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const MANIFEST = "evidence.json";
const MANIFEST_VERSION = 1;
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".webm"]);
const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const VIDEO_MAX_BYTES = 100 * 1024 * 1024;
const MAX_ATTACHMENTS = 50;
const VERIFICATION_RESULTS = new Set(["PASS", "FAIL", "NOT_RUN", "UNAVAILABLE", "FLAKY", "UNKNOWN"]);
const TEXT_KINDS = new Set(["terminal", "request", "response", "benchmark", "test-result", "text"]);
const MEDIA_KINDS = new Set(["screenshot", "recording"]);

const PROFILES = {
  "ui-redesign": {
    section: "Visual Evidence",
    required: [["screenshot", "before"], ["screenshot", "after"]],
    optional: "a short recording when the redesign changes interaction",
    guidance: "Capture the same viewport, theme, data, and flow before and after.",
  },
  "visual-bug-fix": {
    section: "Visual Evidence",
    required: [["screenshot", "before"], ["screenshot", "after"]],
    optional: "a recording when the broken behavior was motion or timing",
    guidance: "Capture the original broken state and the corrected behavior.",
  },
  "new-feature": {
    section: "Visual Evidence",
    required: [["screenshot", "after"]],
    optional: "a 10 to 30 second recording when interaction matters",
    guidance: "A new feature has no before state; mark the baseline not applicable.",
  },
  animation: {
    section: "Visual Evidence",
    required: [["recording", "after"]],
    optional: "",
    guidance: "Record the interaction or transition end to end.",
  },
  mobile: {
    section: "Visual Evidence",
    required: [["screenshot", "after"]],
    optional: "a simulator recording when the flow spans screens",
    guidance: "Use simulator screenshots from the same device and flow.",
  },
  desktop: {
    section: "Visual Evidence",
    required: [["screenshot", "after"]],
    optional: "a recording when the change is interactive",
    guidance: "Capture the application window, not a design mockup.",
  },
  "cli-tui": {
    section: "Evidence",
    required: [["text", "after"]],
    optional: "",
    guidance: "Use the real terminal output or a short terminal recording.",
  },
  "backend-api": {
    section: "Evidence",
    required: [["text", "after"]],
    optional: "",
    guidance: "Show the actual request, response, and the side effect that proves it.",
  },
  performance: {
    section: "Evidence",
    required: [["benchmark", "before"], ["benchmark", "after"]],
    optional: "",
    guidance: "Use comparable benchmarks, commands, and environment.",
  },
  refactor: {
    section: null,
    required: [],
    optional: "",
    guidance: "No visual artifact. Keep regression results in Verification.",
  },
  docs: {
    section: null,
    required: [],
    optional: "",
    guidance: "No visual artifact. Keep the validation output in Verification.",
  },
  other: {
    section: "Evidence",
    required: [],
    optional: "",
    guidance: "Use the best honest evidence for the actual surface.",
  },
};

const ALIASES = new Map(Object.entries({
  ui: "ui-redesign",
  "ui-change": "ui-redesign",
  redesign: "ui-redesign",
  "visual-bug": "visual-bug-fix",
  "visual-fix": "visual-bug-fix",
  bug: "visual-bug-fix",
  feature: "new-feature",
  "new-ui": "new-feature",
  motion: "animation",
  transition: "animation",
  ios: "mobile",
  android: "mobile",
  electron: "desktop",
  app: "desktop",
  cli: "cli-tui",
  tui: "cli-tui",
  terminal: "cli-tui",
  api: "backend-api",
  backend: "backend-api",
  server: "backend-api",
  perf: "performance",
  benchmark: "performance",
  "internal-refactor": "refactor",
  documentation: "docs",
  config: "docs",
  docs_config: "docs",
}));

class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "evidence";
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const hex40 = (value) => typeof value === "string" && /^[0-9a-f]{40}$/i.test(value.trim());

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (key === "paths") {
      const values = [];
      while (argv[index + 1] !== undefined && !argv[index + 1].startsWith("--")) {
        values.push(argv[index + 1]);
        index += 1;
      }
      flags.paths = values;
      continue;
    }
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      if (flags[key] === undefined) flags[key] = next;
      else if (Array.isArray(flags[key])) flags[key].push(next);
      else flags[key] = [flags[key], next];
      index += 1;
    } else {
      flags[key] = true;
    }
  }
  return { positional, flags };
}

const list = (value) => value === undefined ? [] : Array.isArray(value) ? value : [value];

export function normalizeChangeType(value) {
  if (!value) return undefined;
  const key = String(value).trim().toLowerCase().replace(/\s+/g, "-");
  const resolved = ALIASES.get(key) || key;
  return PROFILES[resolved] ? resolved : undefined;
}

export function inferChangeType(paths) {
  const files = list(paths).map((path) => String(path).replaceAll("\\", "/"));
  if (!files.length) return "other";
  const matches = (pattern) => files.some((file) => pattern.test(file));
  if (matches(/(^|\/)(android|ios|xcodeproj|xcworkspace)\//) || matches(/\.(swift|m|mm)$/)) return "mobile";
  if (matches(/(^|\/)(electron|tauri|forge)\//) || matches(/(^|\/)(apps\/desktop|desktop)\//)) return "desktop";
  if (matches(/\.(css|scss|sass|less|tsx|jsx|vue|svelte|astro|html)$/) ||
      matches(/(^|\/)(components|pages|styles|frontend|web|ui)\//)) return "ui-redesign";
  if (matches(/(^|\/)(bench|benchmarks|perf)\//) || matches(/\.(bench|perf)\.[^.]+$/)) return "performance";
  if (matches(/(^|\/)(cli|cmd|tui|bin)\//)) return "cli-tui";
  if (matches(/(^|\/)(api|server|backend|routes|controllers|handlers|services)\//) ||
      matches(/(^|\/)(openapi|swagger)\.(json|ya?ml)$/)) return "backend-api";
  if (files.every((file) => /\.(md|mdx|rst|txt)$/.test(file) || /(^|\/)docs\//.test(file))) return "docs";
  return "refactor";
}

export function selectEvidence({ change, paths } = {}) {
  const explicit = normalizeChangeType(change);
  const resolved = explicit || inferChangeType(paths);
  const profile = PROFILES[resolved];
  if (!profile) throw new CliError(`Unknown change type: ${change}. Use one of: ${Object.keys(PROFILES).join(", ")}`, 2);
  return {
    change: resolved,
    section: profile.section,
    required: profile.required.map(([kind, role]) => ({ kind, role })),
    optional: profile.optional,
    guidance: profile.guidance,
    inferred: !explicit,
  };
}

function evidenceFile(dir) {
  return join(resolve(dir), MANIFEST);
}

export function readManifest(dir) {
  const file = evidenceFile(dir);
  if (!existsSync(file)) throw new CliError(`No evidence manifest at ${file}. Run init first.`, 2);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new CliError(`Evidence manifest is not valid JSON: ${error.message}`, 2);
  }
  validateManifest(manifest);
  return manifest;
}

export function writeManifest(dir, manifest) {
  const file = evidenceFile(dir);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  manifest.updatedAt = new Date().toISOString();
  writeFileSync(tmp, JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
}

export function validateManifest(manifest) {
  if (!manifest || typeof manifest !== "object") throw new CliError("Evidence manifest must be an object.", 2);
  if (manifest.version !== MANIFEST_VERSION) throw new CliError(`Unsupported evidence manifest version: ${manifest.version}`, 2);
  if (!normalizeChangeType(manifest.changeType)) throw new CliError(`Invalid change type: ${manifest.changeType}`, 2);
  if (!hex40(manifest.base)) throw new CliError("Evidence manifest has no valid base commit SHA.", 2);
  if (manifest.candidate !== null && manifest.candidate !== undefined && !hex40(manifest.candidate)) {
    throw new CliError("Evidence manifest has an invalid candidate commit SHA.", 2);
  }
  if (!Array.isArray(manifest.artifacts)) throw new CliError("Evidence manifest artifacts must be an array.", 2);
  if (!Array.isArray(manifest.verification)) throw new CliError("Evidence manifest verification must be an array.", 2);
  if (!manifest.baseline || !["captured", "not-applicable", "missing"].includes(manifest.baseline.status)) {
    throw new CliError("Evidence manifest baseline must be captured, not-applicable, or missing.", 2);
  }
  return true;
}

function resetPrivacy(manifest) {
  manifest.privacy = { reviewed: false, reviewedAt: null, reviewer: null, acknowledgedPii: false };
}

export function setCandidate(manifest, sha) {
  if (!hex40(sha)) throw new CliError("candidate needs --sha <40 character commit SHA>.", 2);
  const next = String(sha).toLowerCase();
  if (manifest.candidate === next) return { candidate: next, changed: false, removedArtifacts: 0, preservedBaseline: manifest.artifacts.filter((artifact) => artifact.role === "before").length };
  const preserved = manifest.artifacts.filter((artifact) => artifact.role === "before");
  const removedArtifacts = manifest.artifacts.length - preserved.length;
  manifest.candidate = next;
  manifest.artifacts = preserved;
  manifest.verification = [];
  manifest.limitations = [];
  resetPrivacy(manifest);
  return { candidate: next, changed: true, removedArtifacts, preservedBaseline: preserved.length };
}

function safeArtifactPath(dir, file) {
  const root = resolve(dir);
  const full = resolve(root, file);
  if (full !== root && !full.startsWith(root + sep)) throw new CliError(`Artifact escapes the evidence directory: ${file}`, 2);
  return full;
}

function inspectMagic(buffer, extension) {
  const starts = (bytes) => buffer.length >= bytes.length && buffer.subarray(0, bytes.length).equals(Buffer.from(bytes));
  if (extension === ".png") {
    return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) && buffer.subarray(-8, -4).toString("latin1") === "IEND";
  }
  if (extension === ".jpg" || extension === ".jpeg") return starts([0xff, 0xd8, 0xff]) && buffer.subarray(-2).equals(Buffer.from([0xff, 0xd9]));
  if (extension === ".gif") return buffer.subarray(0, 6).toString("latin1") === "GIF87a" || buffer.subarray(0, 6).toString("latin1") === "GIF89a";
  if (extension === ".webp") return buffer.subarray(0, 4).toString("latin1") === "RIFF" && buffer.subarray(8, 12).toString("latin1") === "WEBP";
  if (extension === ".svg") return /<svg[\s>]/i.test(buffer.subarray(0, 2048).toString("utf8"));
  if (extension === ".mp4" || extension === ".mov") {
    const box = buffer.subarray(4, 8).toString("latin1");
    return box === "ftyp" || (extension === ".mov" && (box === "moov" || box === "mdat"));
  }
  if (extension === ".webm") return starts([0x1a, 0x45, 0xdf, 0xa3]);
  return true;
}

const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/, "GitHub token"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/, "GitHub token"],
  [/\bsk-[A-Za-z0-9]{20,}\b/, "API key"],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, "Slack token"],
  [/\b(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S{6,}/i, "credential-like assignment"],
];

const PII_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;

function scanPrivacy({ name, text }) {
  const flags = [];
  const haystack = `${name}\n${text || ""}`;
  for (const [pattern, label] of SECRET_PATTERNS) {
    if (pattern.test(haystack)) flags.push({ type: "secret", label });
  }
  if (PII_PATTERN.test(haystack)) flags.push({ type: "pii", label: "email address" });
  return flags;
}

function humanLabel(kind, role) {
  if (role === "before") return "Before";
  if (role === "after") return "After";
  if (role === "demo") return "Demo";
  return `${role === "none" ? "" : role + " "}${kind}`.trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function artifactId(manifest, kind, role, label) {
  const base = `${role}-${kind}-${slug(label)}`;
  if (!manifest.artifacts.some((artifact) => artifact.id === base)) return base;
  let index = 2;
  while (manifest.artifacts.some((artifact) => artifact.id === `${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function addArtifact(dir, manifest, flags) {
  const kind = String(flags.kind || "").trim();
  if (!MEDIA_KINDS.has(kind) && !TEXT_KINDS.has(kind) && kind !== "text") throw new CliError(`Unsupported artifact kind: ${kind}`, 2);
  const role = String(flags.role || (kind === "recording" ? "demo" : "after")).trim();
  if (!["before", "after", "demo", "none"].includes(role)) throw new CliError(`Unsupported artifact role: ${role}`, 2);
  const label = String(flags.label || humanLabel(kind, role));
  const alt = String(flags.alt || label);
  const source = flags.file ? resolve(String(flags.file)) : undefined;
  const inlineText = flags.text !== undefined ? String(flags.text) : undefined;
  if (!source && inlineText === undefined) throw new CliError("add needs --file or --text.", 2);
  if (source && inlineText !== undefined) throw new CliError("add accepts --file or --text, not both.", 2);
  if (inlineText !== undefined && MEDIA_KINDS.has(kind)) throw new CliError(`--text is not valid for ${kind}; capture a real file.`, 2);

  let extension = "";
  let bytes = 0;
  let digest;
  let storedText = inlineText;
  let relativeFile = null;

  if (source) {
    if (!existsSync(source) || !statSync(source).isFile()) throw new CliError(`Artifact file not found: ${source}`, 2);
    extension = extname(source).toLowerCase();
    const buffer = readFileSync(source);
    bytes = buffer.length;
    if (bytes === 0) throw new CliError(`Artifact is empty: ${source}`, 2);
    if (MEDIA_KINDS.has(kind)) {
      if (!IMAGE_EXTENSIONS.has(extension) && !VIDEO_EXTENSIONS.has(extension)) {
        throw new CliError(`Unsupported media extension for ${kind}: ${extension || "(none)"}`, 2);
      }
      const limit = VIDEO_EXTENSIONS.has(extension) ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES;
      if (bytes > limit) throw new CliError(`Artifact exceeds GitHub's ${Math.round(limit / 1024 / 1024)} MB limit: ${source}`, 2);
      if (!inspectMagic(buffer, extension)) throw new CliError(`Artifact looks truncated or is not a valid ${extension} file: ${source}`, 2);
    } else if (!extension) {
      extension = ".txt";
    }
    digest = sha256(buffer);
    if (storedText === undefined && TEXT_KINDS.has(kind)) storedText = buffer.toString("utf8");
    const artifactsDir = join(resolve(dir), "artifacts");
    mkdirSync(artifactsDir, { recursive: true, mode: 0o700 });
    const destination = join(artifactsDir, basename(source));
    let target = destination;
    let index = 2;
    while (existsSync(target) && sha256(readFileSync(target)) !== digest) {
      target = join(artifactsDir, `${basename(source, extension)}-${index}${extension}`);
      index += 1;
    }
    if (resolve(target) !== source) copyFileSync(source, target);
    chmodSync(target, 0o600);
    relativeFile = relative(resolve(dir), target).split(sep).join("/");
  } else {
    storedText = String(storedText).slice(0, 200000);
    const buffer = Buffer.from(storedText);
    bytes = buffer.length;
    if (bytes === 0) throw new CliError("Inline artifact text is empty.", 2);
    digest = sha256(buffer);
  }

  const existing = manifest.artifacts.find((artifact) => artifact.kind === kind && artifact.role === role && artifact.label === label);
  const id = existing ? existing.id : artifactId(manifest, kind, role, label);
  const text = storedText !== undefined && (TEXT_KINDS.has(kind) || kind === "text") ? String(storedText).slice(0, 200000) : undefined;
  const artifact = {
    id,
    kind,
    role,
    label,
    alt,
    file: relativeFile,
    mediaType: extension ? extension.slice(1) : undefined,
    sha256: digest,
    bytes,
    capturedAt: new Date().toISOString(),
    embed: Boolean(flags.embed) || TEXT_KINDS.has(kind) || kind === "text",
    text,
    privacyFlags: scanPrivacy({ name: label, text }),
  };
  if (existing) manifest.artifacts[manifest.artifacts.indexOf(existing)] = artifact;
  else manifest.artifacts.push(artifact);
  resetPrivacy(manifest);
  return artifact;
}

function findArtifact(manifest, predicate) {
  return manifest.artifacts.find(predicate);
}

function artifactHas(manifest, kind, role) {
  return Boolean(findArtifact(manifest, (artifact) => {
    if (artifact.role !== role) return false;
    if (kind === "text") return artifact.kind === "text" || TEXT_KINDS.has(artifact.kind);
    return artifact.kind === kind;
  }));
}

function expectsVerification(profile) {
  return profile === "refactor" || profile === "docs";
}

export function checkEvidence(dir, manifest, options = {}) {
  const errors = [];
  const warnings = [];
  const strict = options.strict !== false;
  const profile = manifest.changeType;

  if (options.base && manifest.base !== options.base) errors.push(`base ${manifest.base} != expected ${options.base}`);
  if (options.candidate) {
    if (!manifest.candidate) errors.push("candidate is not set");
    else if (manifest.candidate !== options.candidate) errors.push(`candidate ${manifest.candidate} != expected ${options.candidate}`);
  }
  if (manifest.baseline.status === "missing") errors.push("baseline was not captured");
  if (options.requirePrivacy && !manifest.privacy?.reviewed) errors.push("privacy review has not been recorded");
  if (options.requirePrivacy) {
    for (const artifact of manifest.artifacts) {
      for (const flag of artifact.privacyFlags || []) {
        if (flag.type === "secret") errors.push(`artifact ${artifact.label} contains a ${flag.label}`);
        else if (flag.type === "pii" && !manifest.privacy?.acknowledgedPii) errors.push(`artifact ${artifact.label} may contain a ${flag.label}`);
      }
    }
  }

  for (const artifact of manifest.artifacts) {
    if (!artifact.file) {
      if (!artifact.text) {
        errors.push(`artifact ${artifact.label} has neither a file nor text`);
      } else {
        const buffer = Buffer.from(artifact.text);
        if (buffer.length !== artifact.bytes) errors.push(`size changed for inline artifact ${artifact.label}`);
        if (sha256(buffer) !== artifact.sha256) errors.push(`hash changed for inline artifact ${artifact.label}`);
      }
      continue;
    }
    let full;
    try {
      full = safeArtifactPath(dir, artifact.file);
    } catch (error) {
      errors.push(error.message);
      continue;
    }
    if (!existsSync(full) || !statSync(full).isFile()) {
      errors.push(`missing artifact ${artifact.label}: ${artifact.file}`);
      continue;
    }
    const buffer = readFileSync(full);
    if (buffer.length === 0) errors.push(`empty artifact ${artifact.label}: ${artifact.file}`);
    if (buffer.length !== artifact.bytes) errors.push(`size changed for ${artifact.label}: ${artifact.file}`);
    if (sha256(buffer) !== artifact.sha256) errors.push(`hash changed for ${artifact.label}: ${artifact.file}`);
    const extension = extname(full).toLowerCase();
    if (MEDIA_KINDS.has(artifact.kind) && !inspectMagic(buffer, extension)) errors.push(`corrupted media ${artifact.label}: ${artifact.file}`);
  }

  if (manifest.candidate === null || manifest.candidate === undefined) errors.push("candidate is not set");

  const required = PROFILES[profile].required;
  for (const [kind, role] of required) {
    if (profile === "animation" && kind === "recording" && role === "after") continue;
    if ((profile === "mobile" || profile === "desktop") && kind === "screenshot" && role === "after") continue;
    if (!artifactHas(manifest, kind, role)) errors.push(`missing ${role} ${kind} for ${profile}`);
  }
  if (profile === "animation" && !manifest.artifacts.some((artifact) => artifact.kind === "recording")) {
    errors.push("animation change needs a recording");
  }
  if ((profile === "mobile" || profile === "desktop") &&
      !artifactHas(manifest, "screenshot", "after") && !artifactHas(manifest, "recording", "after")) {
    errors.push(`missing after screenshot or recording for ${profile}`);
  }
  if (profile === "new-feature" && manifest.baseline.status === "missing") errors.push("new feature needs an explicit not-applicable baseline");
  if (profile === "new-feature" && manifest.baseline.status === "captured" &&
      !artifactHas(manifest, "screenshot", "before") && !artifactHas(manifest, "recording", "before")) {
    errors.push("new feature has a captured baseline but no before artifact; pass --baseline-na or add the before capture");
  }
  if (profile === "mobile" || profile === "desktop") {
    if (manifest.baseline.status === "captured" && !artifactHas(manifest, "screenshot", "before") && !artifactHas(manifest, "recording", "before")) {
      errors.push(`${profile} change has a captured baseline but no before artifact`);
    }
  }
  if (expectsVerification(profile) && !manifest.verification.some((entry) => entry.result === "PASS")) {
    errors.push(`${profile} change needs at least one PASS verification entry`);
  }
  if (manifest.artifacts.length === 0 && manifest.verification.length === 0) errors.push("no evidence was recorded");

  for (const entry of manifest.verification) {
    if (!VERIFICATION_RESULTS.has(entry.result)) errors.push(`invalid verification result for ${entry.label}: ${entry.result}`);
    if (entry.result === "FAIL") errors.push(`verification failed: ${entry.label}`);
    else if (["NOT_RUN", "UNAVAILABLE", "FLAKY", "UNKNOWN"].includes(entry.result)) warnings.push(`verification not passing: ${entry.label} = ${entry.result}`);
  }
  if (profile === "refactor" || profile === "docs") {
    for (const artifact of manifest.artifacts) {
      if (MEDIA_KINDS.has(artifact.kind)) warnings.push(`non-visual change includes media: ${artifact.label}; confirm it is meaningful`);
    }
  }

  return { ok: errors.length === 0, errors, warnings, strict };
}

function canonicalDigest(manifest) {
  const payload = {
    changeType: manifest.changeType,
    base: manifest.base,
    candidate: manifest.candidate,
    artifacts: manifest.artifacts.map((artifact) => ({
      id: artifact.id,
      kind: artifact.kind,
      role: artifact.role,
      label: artifact.label,
      file: artifact.file,
      sha256: artifact.sha256,
      text: artifact.text ? sha256(artifact.text) : null,
    })),
    verification: manifest.verification.map((entry) => [entry.label, entry.result, entry.detail || ""]),
    limitations: manifest.limitations || [],
  };
  return sha256(JSON.stringify(payload));
}

function fenceFor(kind) {
  if (kind === "terminal" || kind === "test-result") return "console";
  if (kind === "request" || kind === "response") return "http";
  if (kind === "benchmark") return "text";
  return "text";
}

const escapeAlt = (value) => String(value).replace(/[\[\]]/g, "");
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function artifactReference(artifact, urls) {
  const known = urls?.get(artifact.id);
  if (known) return known;
  if (artifact.file) return `./${artifact.file}`;
  return null;
}

function renderText(artifact) {
  const text = String(artifact.text || "").trim();
  if (!text) return "";
  const clipped = text.length > 3000 ? `${text.slice(0, 3000)}\n... (truncated)` : text;
  return ["```" + fenceFor(artifact.kind), clipped, "```"].join("\n");
}

export function renderSection(manifest, options = {}) {
  validateManifest(manifest);
  const urls = options.urls || new Map();
  const profile = PROFILES[manifest.changeType];
  const media = manifest.artifacts.filter((artifact) => MEDIA_KINDS.has(artifact.kind));
  const hasVisual = media.length > 0;
  const heading = hasVisual ? "Visual Evidence" : "Evidence";
  const digest = canonicalDigest(manifest);
  const lines = [`<!-- pes-evidence:start sha256:${digest} -->`, `## ${heading}`, ""];

  if (options.limitation) lines.push(`> **Evidence limitation:** ${options.limitation}`, "");

  const before = findArtifact(manifest, (artifact) => artifact.role === "before" && artifact.kind === "screenshot");
  const after = findArtifact(manifest, (artifact) => artifact.role === "after" && artifact.kind === "screenshot");
  const used = new Set();
  if (before && after) {
    const beforeRef = artifactReference(before, urls);
    const afterRef = artifactReference(after, urls);
    if (beforeRef && afterRef) {
      lines.push("| Before | After |", "| --- | --- |");
      lines.push(`| ![${escapeAlt(before.alt)}](${beforeRef}) | ![${escapeAlt(after.alt)}](${afterRef}) |`, "");
      used.add(before.id);
      used.add(after.id);
    }
  }

  for (const artifact of manifest.artifacts) {
    if (used.has(artifact.id)) continue;
    if (TEXT_KINDS.has(artifact.kind) || artifact.kind === "text") {
      const rendered = renderText(artifact);
      if (rendered) lines.push(`### ${artifact.label}`, "", rendered, "");
      used.add(artifact.id);
      continue;
    }
    const ref = artifactReference(artifact, urls);
    if (!ref) continue;
    const title = artifact.role === "demo" ? "Demo" : artifact.label;
    const isVideo = VIDEO_EXTENSIONS.has(extname(artifact.file || "").toLowerCase());
    if (isVideo) {
      lines.push(`### ${title}`, "");
      lines.push(`<!-- pes-evidence:video:${artifact.id} -->`, "");
      if (urls?.get(artifact.id)) lines.push(ref, "");
      else lines.push(`![](${ref})`, "");
    } else {
      lines.push(`### ${title}`, "", `![${escapeAlt(artifact.alt)}](${ref})`, "");
    }
    used.add(artifact.id);
  }

  if (manifest.verification.length) {
    lines.push("### Verified", "");
    for (const entry of manifest.verification) {
      const detail = entry.detail ? `: ${entry.detail}` : "";
      lines.push(`- ${entry.label}: ${entry.result}${detail}`);
    }
    lines.push("");
  }

  for (const limitation of manifest.limitations || []) {
    if (limitation !== options.limitation) lines.push(`> **Evidence limitation:** ${limitation}`, "");
  }

  if (manifest.artifacts.length === 0 && manifest.verification.length === 0) return null;
  lines.push("<!-- pes-evidence:end -->");
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

const MARKER = /<!-- pes-evidence:start[^>]*-->[\s\S]*?<!-- pes-evidence:end -->\n?/;

function evidenceBlock(body) {
  return String(body || "").match(MARKER)?.[0] || "";
}

export function upsertSection(body, section) {
  const text = body || "";
  if (MARKER.test(text)) {
    const index = text.search(MARKER);
    const before = text.slice(0, index).replace(/\s+$/, "");
    const hasPrecedingHeading = /(?:^|\n)## (Visual Evidence|Evidence)\s*$/.test(before);
    const replacement = hasPrecedingHeading
      ? section.replace(/^(<!-- pes-evidence:start[^>]*-->\n)## [^\n]*\n+/, "$1")
      : section;
    return text.replace(MARKER, replacement.trimEnd() + "\n");
  }
  const lines = text.split("\n");
  const headingIndex = lines.findIndex((line) => /^## (Visual Evidence|Evidence)\s*$/.test(line));
  if (headingIndex >= 0) {
    const bodyOnly = section.replace(/^(<!-- pes-evidence:start[^>]*-->\n)## [^\n]*\n+/, "$1");
    lines.splice(headingIndex + 1, 0, "", bodyOnly);
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n*$/, "\n");
  }
  const verificationIndex = lines.findIndex((line) => /^## Verification\s*$/.test(line));
  if (verificationIndex >= 0) {
    lines.splice(verificationIndex, 0, section.trimEnd(), "");
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n*$/, "\n");
  }
  return `${text.replace(/\n*$/, "")}\n\n${section.trimEnd()}\n`.replace(/^\n+/, "");
}

export function detectCapabilities({ gh = process.env.PES_GH || "gh" } = {}) {
  const run = (args) => spawnSync(gh, args, { encoding: "utf8", env: process.env });
  const versionResult = run(["--version"]);
  if (versionResult.error || versionResult.status !== 0) {
    return { gh, available: false, attach: false, authenticated: false, reason: `GitHub CLI not available: ${versionResult.error?.message || versionResult.stderr || "unknown error"}` };
  }
  const versionText = String(versionResult.stdout || "").trim();
  const match = versionText.match(/gh version (\d+)\.(\d+)\.(\d+)/);
  if (!match) return { gh, available: false, attach: false, authenticated: false, reason: `Could not read GitHub CLI version: ${versionText}` };
  const version = `${match[1]}.${match[2]}.${match[3]}`;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  const help = run(["pr", "edit", "--help"]);
  const attach = (help.status === 0 && String(help.stdout || "").includes("--attach")) || major > 2 || (major === 2 && minor >= 99);
  const auth = run(["auth", "status"]);
  const authenticated = auth.status === 0;
  return {
    gh,
    available: true,
    version,
    attach,
    authenticated,
    maxAttachments: MAX_ATTACHMENTS,
    imageMaxBytes: IMAGE_MAX_BYTES,
    videoMaxBytes: VIDEO_MAX_BYTES,
    reason: attach ? undefined : "GitHub CLI 2.99 or newer is required for --attach",
  };
}

function gh(args, options = {}) {
  const result = spawnSync(options.gh || process.env.PES_GH || "gh", args, {
    encoding: "utf8",
    cwd: options.cwd,
    env: process.env,
  });
  if (result.error) throw new CliError(`GitHub CLI failed: ${result.error.message}`);
  return { status: result.status ?? 1, stdout: result.stdout || "", stderr: result.stderr || "" };
}

export function prView({ ghBin, repo, pr }) {
  const result = gh(["pr", "view", String(pr), "--repo", repo, "--json", "body,headRefOid,url"], { gh: ghBin });
  if (result.status !== 0) throw new CliError(`Could not read PR #${pr}: ${result.stderr.trim() || result.stdout.trim()}`);
  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    throw new CliError(`PR response was not JSON: ${error.message}`);
  }
}

export function prEdit({ ghBin, repo, pr, bodyFile, attachments = [], cwd }) {
  const args = ["pr", "edit", String(pr), "--repo", repo, "--body-file", bodyFile];
  for (const attachment of attachments) args.push("--attach", attachment);
  return gh(args, { gh: ghBin, cwd });
}

function attachmentUrlFor(body, artifact) {
  if (!artifact.file) return null;
  const block = evidenceBlock(body);
  if (!block) return null;
  const isVideo = VIDEO_EXTENSIONS.has(extname(artifact.file).toLowerCase());
  if (isVideo) {
    const marker = escapeRegExp(artifact.id);
    const pattern = new RegExp(`<!-- pes-evidence:video:${marker} -->\\s*(https://[^/\\s]+/user-attachments/assets/[^\\s)<>]+)`);
    return block.match(pattern)?.[1] || null;
  }
  const alt = escapeRegExp(escapeAlt(artifact.alt));
  const pattern = new RegExp(`!\\[${alt}\\]\\((https://[^/\\s]+/user-attachments/assets/[^)]+)\\)`);
  return block.match(pattern)?.[1] || null;
}

function mediaAttachments(manifest) {
  return manifest.artifacts.filter((artifact) => MEDIA_KINDS.has(artifact.kind) && artifact.file);
}

function attachSpec(artifact) {
  const path = `./${artifact.file}`;
  return VIDEO_EXTENSIONS.has(extname(artifact.file).toLowerCase()) ? path : `${path}#${artifact.alt}`;
}

function writeBody(dir, name, body) {
  const file = join(resolve(dir), name);
  writeFileSync(file, body.endsWith("\n") ? body : body + "\n", { mode: 0o600 });
  return file;
}

function restorePreviousBody({ ghBin, repo, pr, dir, body }) {
  const previousFile = writeBody(dir, "pr-body.previous.md", body || "");
  return prEdit({ ghBin, repo, pr, bodyFile: previousFile, cwd: dir });
}

export function publishEvidence(dir, options) {
  const { repo, pr, gh: ghBin, dryRun = false, textOnly = false, limitation } = options;
  if (!repo || !pr) throw new CliError("publish needs --repo owner/repository and --pr number.", 2);
  const manifest = readManifest(dir);
  const check = checkEvidence(dir, manifest, { candidate: options.candidate, requirePrivacy: true, strict: true });
  if (!check.ok) throw new CliError(`Evidence check failed:\n${check.errors.map((error) => `  - ${error}`).join("\n")}`, 2);

  const capabilities = detectCapabilities({ gh: ghBin });
  if (!capabilities.available) throw new CliError(capabilities.reason, 3);
  if (!capabilities.authenticated) throw new CliError("GitHub CLI is not authenticated. Run `gh auth login` first.", 3);
  const allMedia = mediaAttachments(manifest);
  if (!capabilities.attach && !textOnly && allMedia.length) {
    throw new CliError(`${capabilities.reason}. Retry with --text-only to publish the text portion, or upgrade gh.`, 3);
  }

  const current = prView({ ghBin, repo, pr });
  if (manifest.candidate !== current.headRefOid) {
    throw new CliError(`Refusing to publish: manifest candidate ${manifest.candidate} != PR head ${current.headRefOid}`, 2);
  }

  const publishManifest = textOnly && allMedia.length
    ? { ...manifest, artifacts: manifest.artifacts.filter((artifact) => !MEDIA_KINDS.has(artifact.kind)) }
    : manifest;
  const media = textOnly ? [] : mediaAttachments(manifest);
  if (media.length > MAX_ATTACHMENTS) throw new CliError(`Too many attachments: ${media.length} > ${MAX_ATTACHMENTS}`, 2);
  const limitationText = limitation || (textOnly && allMedia.length ? "Visual attachments were not published; the published evidence is text only." : undefined);
  const limitationFlags = scanPrivacy({ name: "limitation", text: limitationText || "" });
  if (limitationFlags.some((flag) => flag.type === "secret")) {
    throw new CliError("The evidence limitation contains secret-like content; remove it before publishing.", 2);
  }
  if (limitationFlags.some((flag) => flag.type === "pii")) {
    throw new CliError("The evidence limitation may contain an email address; remove it before publishing.", 2);
  }
  const section = renderSection(publishManifest, { limitation: limitationText });
  if (!section) throw new CliError("No evidence to publish.", 2);
  const body = upsertSection(current.body || "", section);
  const bodyFile = writeBody(dir, "pr-body.md", body);

  if (dryRun) {
    return {
      status: "dry-run",
      bodyFile,
      body,
      attachments: media.map(attachSpec),
      url: current.url,
    };
  }

  const digest = canonicalDigest(publishManifest);
  const currentBlock = evidenceBlock(current.body);
  const alreadyThere = currentBlock.includes(`<!-- pes-evidence:start sha256:${digest} -->`);
  if (alreadyThere && media.every((artifact) => attachmentUrlFor(currentBlock, artifact))) {
    return { status: "already-published", url: current.url, attachments: media.length };
  }

  const attachments = media.map(attachSpec);
  const edit = prEdit({ ghBin, repo, pr, bodyFile, attachments, cwd: dir });
  const after = prView({ ghBin, repo, pr });
  const afterBlock = evidenceBlock(after.body || "");
  const sectionPresent = afterBlock.includes(`<!-- pes-evidence:start sha256:${digest} -->`);
  if (media.length === 0 && (edit.status !== 0 || !sectionPresent)) {
    restorePreviousBody({ ghBin, repo, pr, dir, body: current.body || "" });
    const reason = edit.status !== 0
      ? edit.stderr.trim() || "gh pr edit failed"
      : "the evidence section is missing from the PR body";
    throw new CliError(`Evidence publication failed: ${reason}. The previous PR body was restored.`, 1);
  }
  const found = new Map();
  const failed = [];
  for (const artifact of media) {
    const url = attachmentUrlFor(after.body || "", artifact);
    if (url) found.set(artifact.id, url);
    else failed.push(artifact);
  }

  if (failed.length === 0) {
    if (!sectionPresent) {
      restorePreviousBody({ ghBin, repo, pr, dir, body: current.body || "" });
      throw new CliError("Evidence publication failed: the evidence section is missing from the PR body. The previous PR body was restored.", 1);
    }
    return {
      status: textOnly ? "published-text-only" : "published",
      url: after.url || current.url,
      attachments: found.size,
      limitation: limitationText,
    };
  }

  if (found.size === 0) {
    restorePreviousBody({ ghBin, repo, pr, dir, body: current.body || "" });
    throw new CliError(`Evidence upload failed: ${edit.stderr.trim() || "GitHub returned no attachment URLs"}. The previous PR body was restored.`, 1);
  }

  const knownUrls = new Map(found);
  const partialManifest = {
    ...manifest,
    artifacts: manifest.artifacts.filter((artifact) => !failed.includes(artifact) || !MEDIA_KINDS.has(artifact.kind)),
    limitations: [
      ...(manifest.limitations || []),
      `Attachment upload failed for: ${failed.map((artifact) => artifact.label).join(", ")}.`,
    ],
  };
  const partialSection = renderSection(partialManifest, { urls: knownUrls });
  const partialBody = partialSection ? upsertSection(current.body || "", partialSection) : current.body || "";
  const partialFile = writeBody(dir, "pr-body.partial.md", partialBody);
  const repair = prEdit({ ghBin, repo, pr, bodyFile: partialFile, cwd: dir });
  if (repair.status !== 0) {
    restorePreviousBody({ ghBin, repo, pr, dir, body: current.body || "" });
    throw new CliError(`Partial upload could not be cleaned up: ${repair.stderr.trim() || "body update failed"}. The previous PR body was restored.`, 1);
  }

  return {
    status: "partial",
    url: after.url || current.url,
    attachments: found.size,
    failed: failed.map((artifact) => artifact.label),
    repairStatus: repair.status,
    reason: edit.stderr.trim() || "some attachments did not upload",
  };
}

export function initManifest(dir, flags) {
  const existing = evidenceFile(dir);
  if (existsSync(existing) && !flags.force) throw new CliError(`Evidence manifest already exists: ${existing}. Use --force to replace it.`, 2);
  const changeType = normalizeChangeType(flags.change) || (flags.paths ? inferChangeType(list(flags.paths)) : undefined);
  if (!changeType) throw new CliError("init needs --change <type> or --paths <file...>.", 2);
  if (!hex40(flags.base)) throw new CliError("init needs --base <40 character commit SHA>.", 2);
  if (flags.candidate && !hex40(flags.candidate)) throw new CliError("--candidate must be a 40 character commit SHA.", 2);
  const baselineNa = Boolean(flags["baseline-na"]);
  const manifest = {
    version: MANIFEST_VERSION,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    changeType,
    base: String(flags.base).toLowerCase(),
    candidate: flags.candidate ? String(flags.candidate).toLowerCase() : null,
    baseline: baselineNa
      ? { status: "not-applicable", note: String(flags["baseline-note"] || "New feature: no previous state.") }
      : { status: "captured" },
    privacy: { reviewed: false, reviewedAt: null, reviewer: null, acknowledgedPii: false },
    artifacts: [],
    verification: [],
    limitations: [],
  };
  mkdirSync(resolve(dir), { recursive: true, mode: 0o700 });
  writeManifest(dir, manifest);
  return manifest;
}

export function noteVerification(manifest, flags) {
  const label = String(flags.label || "").trim();
  const result = String(flags.result || "").trim().toUpperCase();
  if (!label) throw new CliError("note needs --label.", 2);
  if (!VERIFICATION_RESULTS.has(result)) throw new CliError(`note --result must be one of ${[...VERIFICATION_RESULTS].join(", ")}.`, 2);
  const entry = { label, result, detail: flags.detail ? String(flags.detail) : undefined };
  const existing = manifest.verification.find((item) => item.label === label);
  if (existing) manifest.verification[manifest.verification.indexOf(existing)] = entry;
  else manifest.verification.push(entry);
  resetPrivacy(manifest);
  return entry;
}

export function markReviewed(manifest, flags) {
  const reviewer = String(flags.reviewer || "agent: visual check");
  const artifactFlags = manifest.artifacts.flatMap((artifact) => artifact.privacyFlags || []);
  const extraFlags = scanPrivacy({
    name: "verification and limitations",
    text: [
      ...manifest.verification.map((entry) => `${entry.label} ${entry.detail || ""}`),
      ...(manifest.limitations || []),
    ].join("\n"),
  });
  const flagsList = [...artifactFlags, ...extraFlags];
  const secrets = flagsList.filter((flag) => flag.type === "secret");
  if (secrets.length) throw new CliError(`Remove secret-like content before marking the evidence reviewed: ${secrets.map((flag) => flag.label).join(", ")}`, 2);
  const pii = flagsList.filter((flag) => flag.type === "pii");
  if (pii.length && !flags["acknowledge-pii"]) throw new CliError("Evidence may contain an email address. Re-check it, then pass --acknowledge-pii.", 2);
  manifest.privacy = {
    reviewed: true,
    reviewedAt: new Date().toISOString(),
    reviewer,
    acknowledgedPii: Boolean(flags["acknowledge-pii"]),
  };
}

function print(value, json) {
  if (json) console.log(JSON.stringify(value, null, 2));
  else if (typeof value === "string") console.log(value);
  else console.log(JSON.stringify(value, null, 2));
}

function usage() {
  return [
    "Usage: evidence.mjs <command> [options]",
    "",
    "Commands:",
    "  plan         --change <type> | --paths <file...> [--json]",
    "  init         --dir <dir> --base <sha> (--change <type> | --paths <file...>) [--candidate <sha>] [--baseline-na]",
    "  candidate    --dir <dir> --sha <sha>",
    "  add          --dir <dir> (--file <path> | --text <text>) --kind <kind> [--role before|after|demo|none] [--label <text>] [--alt <text>]",
    "  note         --dir <dir> --label <text> --result <PASS|FAIL|NOT_RUN|UNAVAILABLE|FLAKY|UNKNOWN> [--detail <text>]",
    "  review       --dir <dir> [--reviewer <text>] [--acknowledge-pii]",
    "  check        --dir <dir> [--candidate <sha>] [--base <sha>] [--require-privacy] [--json]",
    "  render       --dir <dir> [--out <file>] [--json]",
    "  capabilities [--gh <path>] [--json]",
    "  publish      --dir <dir> --repo <owner/repo> --pr <n> [--gh <path>] [--text-only] [--limitation <text>] [--dry-run] [--json]",
  ].join("\n");
}

export function run(argv = process.argv.slice(2)) {
  const { positional, flags } = parseArgs(argv);
  const command = positional[0];
  const dir = flags.dir ? resolve(String(flags.dir)) : undefined;
  const json = Boolean(flags.json);
  if (!command || command === "help" || flags.help) return usage();

  if (command === "plan") {
    const selection = selectEvidence({ change: flags.change, paths: list(flags.paths) });
    const text = [
      `change: ${selection.change}${selection.inferred ? " (inferred)" : ""}`,
      `section: ${selection.section || "none; keep results in Verification"}`,
      `required: ${selection.required.length ? selection.required.map((item) => `${item.role} ${item.kind}`).join(", ") : "none"}`,
      `optional: ${selection.optional || "none"}`,
      `guidance: ${selection.guidance}`,
    ].join("\n");
    return print(json ? selection : text, json);
  }

  if (command === "init") {
    if (!dir) throw new CliError("init needs --dir.", 2);
    return print(json ? initManifest(dir, flags) : `Initialized evidence manifest at ${evidenceFile(dir)}`, json);
  }

  if (command === "candidate") {
    if (!dir) throw new CliError("candidate needs --dir.", 2);
    const manifest = readManifest(dir);
    const result = setCandidate(manifest, flags.sha);
    writeManifest(dir, manifest);
    if (result.changed) {
      return print(json ? result : `Candidate set to ${result.candidate}; removed ${result.removedArtifacts} candidate artifact(s), kept ${result.preservedBaseline} baseline artifact(s), and cleared verification.`, json);
    }
    return print(json ? result : `Candidate already ${result.candidate}`, json);
  }

  if (command === "add") {
    if (!dir) throw new CliError("add needs --dir.", 2);
    const manifest = readManifest(dir);
    const artifact = addArtifact(dir, manifest, flags);
    writeManifest(dir, manifest);
    return print(json ? artifact : `Added ${artifact.label} as ${artifact.file || "inline text"}`, json);
  }

  if (command === "note") {
    if (!dir) throw new CliError("note needs --dir.", 2);
    const manifest = readManifest(dir);
    const entry = noteVerification(manifest, flags);
    writeManifest(dir, manifest);
    return print(json ? entry : `Recorded ${entry.label}: ${entry.result}`, json);
  }

  if (command === "review") {
    if (!dir) throw new CliError("review needs --dir.", 2);
    const manifest = readManifest(dir);
    markReviewed(manifest, flags);
    writeManifest(dir, manifest);
    return print(json ? manifest.privacy : "Privacy review recorded.", json);
  }

  if (command === "check") {
    if (!dir) throw new CliError("check needs --dir.", 2);
    const manifest = readManifest(dir);
    const result = checkEvidence(dir, manifest, {
      candidate: flags.candidate ? String(flags.candidate).toLowerCase() : undefined,
      base: flags.base ? String(flags.base).toLowerCase() : undefined,
      requirePrivacy: Boolean(flags["require-privacy"]),
    });
    if (json) print(result, true);
    else if (result.ok) console.log(`Evidence check PASSED: ${manifest.artifacts.length} artifact(s), ${manifest.verification.length} verification entr${manifest.verification.length === 1 ? "y" : "ies"}.`);
    else console.error(`Evidence check FAILED:\n${result.errors.map((error) => `  - ${error}`).join("\n")}`);
    if (result.warnings.length && !json) console.error(`Warnings:\n${result.warnings.map((warning) => `  - ${warning}`).join("\n")}`);
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (command === "render") {
    if (!dir) throw new CliError("render needs --dir.", 2);
    const manifest = readManifest(dir);
    const section = renderSection(manifest);
    if (!section) throw new CliError("No evidence to render.", 2);
    if (flags.out) {
      writeFileSync(resolve(String(flags.out)), section.endsWith("\n") ? section : section + "\n");
      return print(json ? { out: resolve(String(flags.out)) } : `Wrote ${resolve(String(flags.out))}`, json);
    }
    return print(json ? { section } : section, json);
  }

  if (command === "capabilities") {
    const capabilities = detectCapabilities({ gh: flags.gh ? String(flags.gh) : undefined });
    return print(json ? capabilities : [
      `gh: ${capabilities.gh}`,
      `version: ${capabilities.version || "unknown"}`,
      `attach: ${capabilities.attach ? "yes" : "no"}`,
      `authenticated: ${capabilities.authenticated ? "yes" : "no"}`,
      capabilities.reason ? `reason: ${capabilities.reason}` : "",
    ].filter(Boolean).join("\n"), json);
  }

  if (command === "publish") {
    if (!dir) throw new CliError("publish needs --dir.", 2);
    const result = publishEvidence(dir, {
      repo: flags.repo ? String(flags.repo) : undefined,
      pr: flags.pr ? String(flags.pr) : undefined,
      gh: flags.gh ? String(flags.gh) : undefined,
      textOnly: Boolean(flags["text-only"]),
      limitation: flags.limitation ? String(flags.limitation) : undefined,
      dryRun: Boolean(flags["dry-run"]),
      candidate: flags.candidate ? String(flags.candidate).toLowerCase() : undefined,
    });
    return print(json ? result : `${result.status}${result.url ? `: ${result.url}` : ""}`, json);
  }

  throw new CliError(`Unknown command: ${command}\n\n${usage()}`, 2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    console.error(error instanceof CliError ? error.message : error.stack || String(error));
    process.exit(error instanceof CliError ? error.exitCode : 1);
  }
}
