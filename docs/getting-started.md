# Getting started

## Prerequisites

- **Node 20 or later.** The installer, backup tool, validator, and their tests have no npm dependencies.
- **[T3 Code](https://github.com/pingdotgg/t3code).** PES activates automatically inside T3 sessions. A terminal-only agent session can still read skills by path, but it does not get PES routing.
- **A supported host CLI.** Claude Code, Codex, Antigravity, or Kiro must be installed and signed in for that host to run. The installer checks the Claude Code, Codex, and Kiro CLIs and skips a missing one; Antigravity profiles are written directly. A missing CLI is reported.
- **`git` and, for PR workflows, `gh`.** `gh` 2.99 or newer is required to attach visual evidence to a pull request.
- Optional: Python 3 for the Bun-free PR watcher, Bun for the richer `watch-pr` script, and Java/TLA+ or Lean only when you use `statechart`.

## Install

From the published repository:

```sh
npx -y github:mithatakbulut/personal-engineering-skills install
npx -y github:mithatakbulut/personal-engineering-skills doctor
```

Until the repository is public, use the local-checkout path below.

From a local checkout:

```sh
node tools/install.mjs install
node tools/install.mjs doctor
```

A local run installs the checkout itself, so it needs no remote tag. A home whose `pes` marketplace already tracks another source is reported, not switched; see [troubleshooting](troubleshooting.md). Add `--source <owner/repo|git-url|dir>` to install another copy, and repeat `--claude-home`, `--codex-home`, or `--kiro-home` to manage additional homes. `--json` prints the machine-readable report. The installer exits non-zero when a check fails.

The installer is convergent. Running it again at the same version changes nothing unless a managed file drifted.

### What the installer changes

| Host | Location | What PES writes |
|---|---|---|
| Claude Code | `~/.claude`, `$CLAUDE_CONFIG_DIR`, or the T3 instance's home | Marketplace and plugin at user scope through `claude plugin`; PES entries in `settings.json`, `plugins/known_marketplaces.json`, and `plugins/installed_plugins.json` |
| Codex | `~/.codex`, `$CODEX_HOME`, or the instance's home | Marketplace and plugin; a `v<version>` marketplace pin and the session-start hook trust in `config.toml` through `codex app-server` |
| Antigravity | Each T3 profile at `<T3 userdata>/providers/antigravity/<sha256 of instance ID>/config/plugins/pes` | A plugin copy, generated `hooks.json`, and an install record |
| Kiro | `$KIRO_HOME` or `~/.kiro` | A `pes/` plugin copy, one `skills/<name>` link per skill, and `hooks/pes.json` |
| Any | `~/.config/pes/models.md` (`$XDG_CONFIG_HOME/pes/models.md` when set) | Moves a legacy `pes-models.md` sheet to the machine path and leaves a link or copy behind |

The installer never reads provider auth files or credentials. It does not overwrite unrelated provider settings, custom skills, or your model sheet.

`doctor` writes no PES files, but starting the Codex app-server can refresh a Git marketplace, as any T3 Codex thread does.

## Configure models

Run `/pes-setup` (Claude Code `/pes:pes-setup`, Codex `$pes:pes-setup`). It reads the live provider catalog, asks for a reasoning budget, and writes `~/.config/pes/models.md`. In T3 Code you can also use `/side Configure PES models` for a quick assignment change.

Every role has a built-in default in [`plugins/pes/models.json`](../plugins/pes/models.json). A role with no line in your sheet runs on its default. If a default model is not available on your provider, the delegation fails with the rejected target instead of quietly switching to another model.

One provider is enough. Use multiple providers when you want a different family to review implementation, or a cheaper model for worker steps. See [configuration.md](configuration.md).

## Start a task

- Claude Code: `/pes:pes-mode <task>`
- Codex: `$pes:pes-mode <task>`
- Antigravity or Kiro: `/pes-mode <task>`
- OpenCode: pass an absolute path to `plugins/pes/skills/pes-mode/SKILL.md` or `pes-mode/worker.md` in the `delegate_task` brief

In a host whose session hook is active, you can also describe the task without naming a skill. PES activates for work that touches multiple files, changes a shared contract, involves a design choice or non-trivial risk, or fixes a bug with an unknown cause.

A useful prompt states the goal and how to tell it worked. You do not need to list skills; `pes-mode` selects the playbook.

Simple questions, one-line edits, and informational requests stay lightweight. Say "skip PES", "no PES", or "just answer directly" to opt out for a request.

## Update, back up, and uninstall

```sh
node tools/backup.mjs create                 # before an update
node tools/install.mjs update
node tools/install.mjs doctor
node tools/backup.mjs restore --dir <backup> # after a failed update
node tools/install.mjs uninstall             # removes verified PES files only
```

A restore reports `EXACT_RESTORED`, `PARTIAL_PRESERVED`, `FAILED`, or `DRY_RUN`. Only `EXACT_RESTORED` means every managed path matches. User-added or modified files are preserved and named. Close provider sessions during a restore; the PES home lock orders PES commands, not a running provider.

Uninstall preserves your model sheet, `config/policy.md`, custom skills, and unrelated provider configuration.

## Next

- [Workflows](workflows.md) explains routing, review, verification, and PR delivery.
- [Skills and playbooks](skills.md) lists what you can invoke.
- [Compatibility](capability-matrix.md) separates what is installed from what was exercised live.
- [Troubleshooting](troubleshooting.md) covers install, hook, model, and restore failures.
