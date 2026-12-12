#!/usr/bin/env node
// Report-only ambient preflight: what is already open, checked out, and
// authenticated — so an agent checks before asking. Writes nothing.
//
// Usage: node tools/preflight.mjs [repo-dir ...]   (default: cwd)
//
// Sections: disk, per-repo worktrees/branch/dirty state, gh auth, toolchain
// presence for common CLIs. Anything unavailable is reported as unavailable,
// never guessed.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

function run(cmd, args, cwd, { stderrToo = false, git = false } = {}) {
  // Capture output even on non-zero exit (e.g. `gh auth status` reports a
  // stale secondary account yet exits 1 while a primary account is valid,
  // and writes its report to stderr).
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 15000, env: { ...process.env, ...(git ? { GIT_OPTIONAL_LOCKS: "0" } : {}) } });
  if (r.error) return null;
  const out = ((r.stdout || "") + (stderrToo ? (r.stderr || "") : "")).trim();
  return out || null;
}

export function preflight(repos) {
  const lines = ["# Preflight (report-only)", ""];
  const df = run("df", ["-h", "/"]);
  lines.push("## Disk", df ? "```\n" + df.split("\n").slice(-1)[0] + "\n```" : "unavailable", "");
  for (const repo of repos) {
    lines.push(`## Repo: ${repo}`);
    if (!existsSync(repo + "/.git") && !existsSync(repo)) { lines.push("not found", ""); continue; }
    const wt = run("git", ["worktree", "list", "--porcelain"], repo, { git: true });
    const branch = run("git", ["branch", "--show-current"], repo, { git: true });
    const dirty = run("git", ["status", "--porcelain"], repo, { git: true });
    lines.push(`- branch: ${branch ?? "unavailable (detached or not a repo)"}`);
    lines.push(`- dirty: ${dirty === null ? "unavailable" : dirty ? dirty.split("\n").length + " changed entr(ies)" : "clean"}`);
    lines.push(`- worktrees: ${wt ? wt.split("\n").filter(l => l.startsWith("worktree ")).length : "unavailable"}`);
    lines.push("");
  }
  const gh = run("gh", ["auth", "status"], undefined, { stderrToo: true });
  lines.push("## GitHub CLI auth", gh && /Logged in/.test(gh) ? "authenticated session reported by `gh auth status`" : "unavailable or not logged in — run `gh auth status`", "");
  const tools = ["git", "gh", "node", "docker"];
  lines.push("## Toolchain on PATH");
  for (const t of tools) {
    const p = run("/usr/bin/which", [t]);
    lines.push(`- ${t}: ${p || "missing"}`);
  }
  return lines.join("\n") + "\n";
}

const isMain = process.argv[1]?.endsWith("preflight.mjs");
if (isMain) {
  const repos = process.argv.slice(2).length ? process.argv.slice(2) : [process.cwd()];
  process.stdout.write(preflight(repos));
}
