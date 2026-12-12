# Host compatibility

**Version `0.1.0`.** This page separates what PES ships, what the installer verifies locally, and what was exercised against a live provider.

## How to read a claim

| Label | Meaning |
|---|---|
| **Installed** | The installer writes and verifies the files for that host |
| **Discovered** | The host can see the skill or plugin |
| **Automatic** | The session-start hook tells the host when to activate `pes-mode` |
| **Invocable** | You can name the skill directly |
| **Delegated** | The host can run a `delegate_task` child for PES |
| **Structural** | A repository test checks the files, routing text, or manifest |
| **Live-tested** | A real provider session was recorded in this repository |

Structural checks do not prove a live model follows an instruction. Live-tested claims are rare in this repository; most runtime behavior is unverified.

## Distribution and activation

| Host | Installer manages | Automatic `pes-mode` activation | Direct invocation | Delegated leaf | Hook runtime |
|---|---|---|---|---|---|
| **Claude Code** | Yes: marketplace and plugin at user scope through `claude plugin` | Yes, inside a T3-started session | `/pes:<skill>` | Yes | POSIX `session-start.sh claude`; PowerShell on Windows |
| **Codex** | Yes: marketplace, plugin, tag pin, and hook trust | Yes, inside a T3-started session | `$pes:<skill>` | Yes | POSIX `session-start.sh codex`; PowerShell on Windows |
| **Antigravity** | Yes: a plugin copy per T3 profile | Yes, inside a T3-started session | `/<skill>` | Yes | `session-start.sh antigravity`; PowerShell on Windows |
| **Kiro** | Yes: plugin copy, skill links, and `hooks/pes.json` | Yes, inside a T3-started session | `/<skill>` | Yes | `session-start.sh kiro <copy>` |
| **OpenCode** | **No.** No global install, agent config, or hook | **No.** Routing needs an explicit path or your own `AGENTS.md` | Absolute `SKILL.md` path only | Yes | None |
| **Devin** | No installer path | No | Not claimed | Not claimed | The root `hooks.json` carries an inherited upstream entry |

"PES is the default engineering workflow" is true only for hosts whose session hook the installer writes, and only inside T3 Code sessions. It is not true for OpenCode.

## Model routing and observation

| Host | Reasoning option | `executedModel` observed | Notes |
|---|---|---|---|
| Claude Code | `effort` | Not recorded in this repository | Treat as unverified |
| Codex | `reasoningEffort` | Recorded in historical internal runs | Accepted options are echoed, not independently attested |
| Antigravity | `thought_level` | `null` = unknown | Historical observation |
| Kiro | Per Kiro/ACP catalog | Not recorded | The sheet validator checks the live catalog when given one |
| OpenCode | `variant` | `null` = unknown | Historical observation |

PES never substitutes a rejected target. `inherit-parent` and `auto` mean "omit the target", not "pick another model". Adaptive effort is off unless the sheet sets `# adaptive effort: on`. Adaptive routing is a separate opt-in with one validated escalation target. See [configuration.md](configuration.md).

## Permission boundaries

`delegate_task` briefs can say "inspect only, change no file", but PES does not assume a native read-only permission flag on every host. A read-only brief is a behavioral instruction, not a sandbox. Reviewers and investigators therefore:

- use a disposable checkout or worktree when work is untrusted or concurrent;
- are told exactly which paths they may read or write;
- have their claims checked against the diff, tests, and artifact rather than trusted as authority.

Use native read-only tool permissions where a host documents them. PES does not invent a capability field. Branch protection and the harness permission layer remain the enforcement boundary.

## Supervised browser

`supervised-browser` ships in the plugin and survives upstream regeneration as a preserved file. Structural validation proves the skill file, the automatic routing text, the `pes-mode` autonomy exception, the leaf handback rule, and the no-block principle exception. Those checks do not prove a live model follows the policy.

T3 Code's preview tools were inspected in a live T3 session: `preview_status` reports tab ownership, a visible state, and pending dialogs. That is evidence for the browser control surface, not for remote or mobile delivery. Remote streaming, mobile viewing, mobile notifications, and native question behavior under Full access remain unverified.

## Platforms

- Node 20 or later for the installer, backup, validator, and tests. No npm dependencies for those tools.
- POSIX shell for the Claude Code, Codex, Antigravity, and Kiro hooks.
- PowerShell 5.1 or later for the Windows Codex/Antigravity hook adapter. CI runs the PowerShell parity checks on Windows.
- `gh` 2.99 or newer for native PR attachment upload.
- Optional: Python 3 for `pr-wait`, Bun for `watch-pr`, Java/TLA+ or Lean only when using `statechart`.

## What CI proves

CI proves distribution validation, installer and backup safety regressions, manifest and hook parity, package boundaries, genuine pinned upstream regeneration, the statechart suite, the watch-PR suite, and the offline model-sheet tests.

CI does not prove that a live provider accepted a model, that an agent followed a prompt, or that a particular host loaded a skill at runtime. Those stay unverified until a real isolated smoke run is recorded. [ci.md](ci.md) lists the suites and the local commands.
