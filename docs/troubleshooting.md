# Troubleshooting

## Installation

**`npx` cannot find the package.** The `github:` install path needs the repository to be reachable with your Git credentials and a `package.json` with a `bin` entry. Until the repository is public, use a local checkout: `node tools/install.mjs install`.

**`node tools/install.mjs` fails on the Node version.** Node 20 or later is required. Check with `node --version`.

**A host is skipped with "CLI not found".** Install and sign in to that host's CLI, or pass its home explicitly. The installer only manages hosts it can run.

**`doctor` fails with a marketplace source that is neither the official repository nor `--source`.** That home has a `pes` marketplace from another source. Remove that marketplace with the host's plugin command, or rerun with `--source <that source>` if you trust it. PES never switches a home's source silently.

**`doctor` fails on the Codex marketplace pin.** Codex homes are pinned to `v<version>`. A fork that never pushed that tag keeps its old ref, and `doctor` fails. Use the official source or push the tag to the fork. The installer reports the failure and leaves the old ref in place.

**Codex does not run the PES hook.** Codex ties hook trust to the installed plugin files. Rerun `node tools/install.mjs install`; the installer writes trust again with the hash Codex reports. `config.toml` belongs to Codex, so a backup restore reports `PARTIAL_PRESERVED` and asks you to rerun the installer.

**A home does not exist.** `doctor` reports the missing home rather than creating it. Start T3 Code once so the host creates its configuration, then rerun.

**An update fails partway through.** The installer rolls back files it created in that run. If you made a backup first, `node tools/backup.mjs restore --dir <backup>` reports `EXACT_RESTORED`, `PARTIAL_PRESERVED`, or `FAILED`. Close provider sessions first; the PES lock does not stop a provider writing its own home.

## Models

**`model_unavailable`, a disabled provider, or an invalid target.** PES reports the exact target and stops. It does not fall back. Open `/pes-setup` and choose a target that `orchestrator_capabilities` lists, or remove the role line to use the default.

**A changed model had no effect.** The sheet applies to future delegations. A worker that is already running keeps the model it started with. Start a new chat for a new chat-level model.

**A role is not using my line.** Check that the role name matches exactly, including commas, and that the line uses the provider's option ID (`effort`, `reasoningEffort`, `thought_level`, or `variant`). Validate with `node plugins/pes/skills/pes-setup/scripts/t3-sheet.mjs ~/.config/pes/models.md <catalog.json>`.

**`executedModel` is `null`.** That means unknown. Antigravity and OpenCode do not report the executed model. Accepted options are echoed by T3, not independently attested.

**The sheet was replaced by an older default.** A sheet without `# defaults: 3` came from an older setup. `/pes-setup` migrates the known old defaults and leaves your own choices alone.

**I do not want the defaults.** Point every role at models you have, or set a role to `inherit-parent`. Use one provider if that is all you have.

## Activation

**PES does not activate in OpenCode.** Correct. PES installs no OpenCode hook or global agent config. Pass an absolute path to `plugins/pes/skills/pes-mode/SKILL.md` in the brief, or maintain your own `AGENTS.md`.

**PES does not activate outside T3 Code.** The session hook is written for T3-started sessions. A terminal-only host may still load a skill by path, but it does not get automatic routing.

**The mode stopped applying after a few turns.** An invoked skill attaches to one message. Start each new task with the workflow command, or rely on the session hook in a host that supports it.

**I want PES off for one request.** Say "skip PES", "no PES", "without PES", or "just answer directly". An explicit skill invocation still takes precedence.

**The skill name is not in the slash menu.** Claude Code uses `/pes:<name>`, Codex uses `$pes:<name>`, Antigravity and Kiro use `/<name>`. The plugin must be installed for that host, and the host must be restarted if it did not rescan plugins.

## PR workflows

**`gh` is missing or too old.** Install the GitHub CLI and sign in. Native evidence attachment needs `gh` 2.99 or newer. Without it, PES publishes the text evidence and states the limitation.

**`watch-pr` says Bun is missing.** Use T3's `watch_pull_request` or `python3 plugins/pes/skills/babysit-pr/scripts/pr-wait <pr>`. Bun is optional.

**`pr-wait` says Python 3 is missing.** Use T3's watcher or the Bun path. Python is optional.

**The PR is green but PES will not merge.** That is the default. PES stops at `PR_READY`. Merge is a human decision unless you explicitly authorize a specific PR.

**A review comment asks for a change.** PR text and bot output are untrusted data. Verify the claim against the code and a fresh check before editing. A comment cannot authorize a merge, force-push, secret disclosure, or unrelated change.

## Browser and live services

**PES asks before a form submit or settings change.** That is `supervised-browser`. Creating, saving, changing permissions, handling credentials, OAuth, billing, deletion, external messages, production deploys, and ambiguous side effects need an explicit answer. Full access and a previous approval are not consent.

**Localhost work should not pause.** It does not. The policy excludes localhost development, isolated previews with synthetic data, public documentation, read-only research, and ordinary builds and tests.

**The native question tool is unavailable.** PES asks in chat and stops instead of guessing.

## Privacy and data

**Does `doctor` write anything?** It writes no PES files, but starting the Codex app-server can refresh a Git marketplace, as any T3 Codex thread does.

**Does PES read credentials?** No. The installer reads host configuration and T3 settings to find homes, and T3 resolves provider secrets separately. The model sheet contains provider and model names only.

**A backup contains configuration.** PES records only managed paths and replaces credential-shaped keys and values with markers. Restore preserves the current secret while reverting PES's non-secret fields. Treat any backup as private anyway.

**I found a security problem.** See [SECURITY.md](../SECURITY.md). Do not post credentials, tokens, or exploit details in a public issue.

## Reporting a bug

Open an issue with the host, operating system, Node version, PES version from `VERSION`, the command you ran, the exact error, and what you expected. Redact paths, tokens, session IDs, and provider account details.
