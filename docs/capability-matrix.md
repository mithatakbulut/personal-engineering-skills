# PES provider capability matrix

**Version `0.1.0` · active reference · 2026-12-02**

This matrix separates what PES ships, what the installer verifies locally, and
what was exercised against a live provider. A cell marked **verified** has a
reproducible command or test behind it; **unverified** means the repository has
no evidence in this pass. Historical smoke reports live in `docs/archive/` and
are not current claims.

## Distribution and activation

| Host | Installer manages | Automatic coordinator activation | Explicit skill invocation | Delegated leaf | Hook runtime |
|---|---|---|---|---|---|
| **Claude Code** | Yes: marketplace + plugin through `claude plugin`, user scope | Yes: `hooks.json` SessionStart **when T3 starts the session** | `/pes:<skill>` | Yes (`delegate_task`) | POSIX `session-start.sh claude` |
| **Codex** | Yes: marketplace + plugin + hook trust through `codex app-server` | Yes: `codex-hooks.json` SessionStart **when T3 starts it** | `$pes:<skill>` | Yes | POSIX `session-start.sh codex`; PowerShell on Windows |
| **Antigravity** | Yes: copies the plugin into each T3 profile | Yes: generated `hooks.json` SessionStart **when T3 starts it** | Bare names, e.g. `/pes-mode` | Yes | `session-start.sh antigravity`; PowerShell on Windows |
| **Kiro** | Yes: copies the plugin, links each skill, writes `hooks/pes.json` | Yes: SessionStart + PostCompact **when T3 starts it** | Bare names | Yes | `session-start.sh kiro <copy>` |
| **OpenCode** | **No.** PES does not write a global OpenCode install, agent config, or hook | **No verified automatic activation.** The installer creates only optional skill links; routing requires an explicit absolute path in the brief or a user-maintained `AGENTS.md` | Explicit absolute `SKILL.md` path only | Yes | None |
| **Devin** | No installer path | No | Not claimed | Not claimed | Root `hooks.json` carries the upstream Devin entry |

Key consequence: "PES is the default engineering workflow" is true for hosts
whose session hook the installer writes (Claude Code, Codex, Antigravity, Kiro,
and only inside T3 sessions). It is **not** true for OpenCode. OpenCode is
supported for explicit delegated work, with model IDs and options passed by the
parent.

## Model routing and observation

| Host | Accepted reasoning option | `executedModel` observed | Notes |
|---|---|---|---|
| Claude Code | `effort` | Not re-tested in this pass | Historical reports claim it is reported; treat as **unverified** |
| Codex | `reasoningEffort` | Yes (historical) | Accepted options are echoed, not independently attested |
| Antigravity | `thought_level` | `null` = **unknown** | Historical |
| Kiro | Per Kiro/ACP catalog | Not verified | The sheet validator checks the live catalog when given one |
| OpenCode | `variant` | `null` = **unknown** | Historical |

PES never substitutes a rejected target. `inherit-parent`/`auto` means "omit
`target`", not "pick another model". Adaptive effort is off unless the sheet
sets `# adaptive effort: on`. Adaptive model routing is a separate opt-in: it
stays off unless the sheet also sets `# adaptive routing: on` with one validated
`escalation target:` line, and enabling it authorizes neither an effort change
nor a fallback.

## Permission boundaries

`delegate_task` briefs can say "inspect only, change no file", but PES does not
assume a native read-only permission flag on every host. A read-only brief is a
behavioral instruction, not a sandbox. Reviewers and investigators therefore:

- use a disposable checkout/worktree when the work is untrusted or concurrent;
- are told exactly which paths they may read or write;
- have their claims checked against the diff, tests, and artifact rather than
  trusted as an authority.

Native read-only tool permissions should be used when a host documents and
exposes them; PES does not invent a capability field. Branch protection and the
harness permission layer remain the enforcement boundary.

## Supervised browser

`supervised-browser` is an instruction-based policy. It ships in the plugin and
survives upstream regeneration through `PRESERVED_FILES`. Structural validation
proves the skill file, the automatic routing text in the session hook, the
`pes-mode` autonomy exception, the leaf handback rule, and the no-block
principle exception. Those checks do not prove that a live model follows the
policy.

T3 Code's `preview_*` tools were inspected in a live T3 session. `preview_status`
reports tab ownership, a visible state, and pending dialogs. That is evidence
for the browser control surface, not for remote or mobile delivery. Remote
streaming, mobile viewing, mobile notifications, and native question behavior
under Full access remain **unverified** until an isolated run records them.

## Supported platforms

- Node 20 or later for the installer, backup, validator, and tests. No npm
  dependencies for those tools.
- POSIX shell for the Claude Code, Codex, Antigravity, and Kiro hooks.
- PowerShell 5.1 or later for the Windows Codex/Antigravity hook adapter. CI
  runs the PowerShell parity and host-adapter checks on Windows.
- OpenCode and Kiro specialist assets have no extra base-install dependency.
  `statechart` may need Java/TLA+ or Lean only when that skill is used;
  `watch-pr` needs Bun only when that script is invoked directly.

## What CI proves and does not prove

CI proves distribution validation, installer/backup safety regressions,
manifest and hook parity, package boundaries, genuine pinned upstream
regeneration, and the offline watch-pr/sheet suites. CI does not prove that a
live provider accepted a model, that an agent followed a prompt, or that a
particular host loaded a skill at runtime. Those stay **unverified** until a
real isolated smoke run is recorded.
