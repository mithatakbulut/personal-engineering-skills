# Personal Engineering Skills (PES) — Usage Guide

Quick reference for **PES `0.1.0`** (`plugins/pes/` + `config/policy.md`).

## 1. Available Skills & Invocation Syntax

| Harness | Primary Workflow & Core Skills | Complementary PR Skills |
|---|---|---|
| **Antigravity** (T3 Coordinator) | `/pes:pes-mode`, `/pes:pes-setup`, `/pes:pes-help`, `/pes:deslop`, `/pes:fix-ci`, `/pes:fix-merge-conflicts`, `/pes:get-pr-comments`, `/pes:make-pr-easy-to-review`, `/pes:what-did-i-get-done` | `/pes:file-pr`, `/pes:leaving-pr-comments`, `/pes:babysit-pr` |
| **Codex** | `$pes:pes-mode`, `$pes:pes-setup`, `$pes:pes-help`, `$pes:interrogate`, `$pes:arena`, `$pes:swarm` | `$pes:file-pr`, `$pes:leaving-pr-comments`, `$pes:babysit-pr` |
| **OpenCode** | Pass explicit absolute paths to `plugins/pes/skills/<name>/SKILL.md` or `pes-mode/worker.md` in `delegate_task` briefs | `file-pr`, `leaving-pr-comments`, `babysit-pr` (when linked in `~/.config/opencode/skills/`) |

*(Note: `pes-mode` routes internally to 72 bundled skills including `architect`, `tdd`, `how`, `why`, `blast-radius`, `create-verification-skill`, `maintain-verification-skill`, `pr-visual-evidence`, `supervised-browser`, `thermo-nuclear-review`, and 24 `principle-*` leaves.)*

## 2. Default Engineering Workflow (Automatic Activation)

PES (`pes:pes-mode`) is the **default engineering workflow** for hosts where the installer writes a session hook: Claude Code, Codex, Antigravity, and Kiro, and only inside a T3-started session. No explicit `/pes:pes-mode` or `$pes:pes-mode` slash command is required there. **OpenCode is different:** PES does not install a global OpenCode agent config or hook, so it does not auto-activate there. Pass an absolute `SKILL.md` path in the brief, or maintain an `AGENTS.md` yourself. See [capability-matrix.md](capability-matrix.md).

- **Automatic activation**: Triggers when a task touches multiple files, changes a signature other files call, involves design/architecture choices, has non-trivial risk (shared contracts, auth, infra, PR/CI workflows), or is an unknown-cause bug or performance issue. Only the matching playbook and leaf skills are loaded on demand.
- **Supervised browser activation**: When a task, or a step discovered mid-task, requires operating a live external service through a browser, PES loads `supervised-browser` before the first consequential action. Localhost development, isolated preview checks with synthetic data, public documentation, read-only research, and ordinary coding, terminal commands, builds, and tests stay autonomous.
- **Lightweight bypass**: Simple questions, informational requests, and contained single-file/one-line edits are handled directly without loading `pes-mode` or spawning unnecessary delegates.
- **Overrides & opt-outs**: Explicit skill invocations (`/pes:<skill>`, `$pes:<skill>`) take precedence. Natural-language opt-outs (e.g., `"skip PES"`, `"no PES"`, `"without PES"`, `"just answer directly"`) disable PES routing for the request.
- **Policy & routing**: All sessions follow [config/policy.md](../config/policy.md) and `~/.config/pes/models.md` (`max_active_workers: 1` serial across all workflows, no silent model or effort fallback, `# adaptive effort: off` and `# adaptive routing: off` by default, stop at `PR_READY`). Adaptive model routing is a separate opt-in: `# adaptive routing: on` plus one validated `escalation target:` line authorizes at most one escalation per task or PR, and never enables effort changes or fallback. Note that these behavioral rules are instruction-based policies, whereas `tools/validate-pes.mjs` and `tools/install/*.mjs` provide deterministic structural and filesystem guarantees.

## 3. Current Model & Effort Assignments (`~/.config/pes/models.md`)

| Role | Configured Target (`providerInstanceId/model` + option) |
|---|---|
| `feature, refactoring` | `codex/gpt-6.2-sol reasoningEffort=high` |
| `bug-fix` | `codex/gpt-6.2-sol reasoningEffort=high` |
| `perf-issue` | `codex/gpt-6.2-sol reasoningEffort=high` |
| `hillclimb` | `codex/gpt-6.2-sol reasoningEffort=high` |
| `judgment and prose` | `antigravity/gemini-4-hydrogen thought_level=medium` |
| `arena runners` | `codex/gpt-6.2-sol reasoningEffort=high`, `antigravity/gemini-4-neon thought_level=xhigh`, `opencode/opencode-go/deepseek-v4-pro variant=high` |
| `arena cross-judge pool` | `codex/gpt-6.2-sol reasoningEffort=high`, `antigravity/gemini-4-neon thought_level=xhigh` |
| `swarm workers` | `opencode/opencode-go/deepseek-v4.1-flash variant=high` |
| `interrogate reviewers` | `codex/gpt-6.2-sol reasoningEffort=high`, `antigravity/gemini-4-neon thought_level=xhigh`, `opencode/opencode-go/deepseek-v4-pro variant=high` |
| `session hook` | `on` |

## 4. Changing Model Assignments

- **Native side chat**: Enter `/side Configure PES models` (or `/btw Configure PES models`) in the T3 composer. The side chat uses `pes-setup` to show live providers, models, reasoning options, and current assignments. Ask, for example, “set bug-fix to codex/<model> with high reasoning”, “add <provider>/<model> to arena runners”, or “revert the last change”. Quick edits preserve unrelated settings, validate before an atomic save, and apply to future delegations, including in an active coordinator. Running workers keep their original model. The recovery copy is `models.md.previous`; the active source remains `models.md`.
- **Interactive**: Run `/pes:pes-setup` (Antigravity) or `$pes:pes-setup` (Codex) in a T3 thread. It queries `orchestrator_capabilities` and updates `~/.config/pes/models.md`.
- **Manual**: Edit `~/.config/pes/models.md` and validate with `node plugins/pes/skills/pes-setup/scripts/t3-sheet.mjs ~/.config/pes/models.md <catalog.json>`. Never use `claudeAgent/*` while `claudeAgent` is disabled in T3. Adaptive model routing stays off unless you add `# adaptive routing: on` and one concrete `escalation target: <providerInstanceId>/<modelId> <optionId>=<value>` line. The target must dispatch in the catalog; `inherit-parent`, `auto`, and lists are rejected. Leave both lines out to keep the previous fixed-routing behavior.

## 5. Initializing Project-Specific Verification

- In a new or unverified repository, ask the coordinator to run `/pes:create-verification-skill` (or read `plugins/pes/skills/create-verification-skill/SKILL.md`).
- When the app's behavior or feature map drifts, run `/pes:maintain-verification-skill`.
- When a PR changes a user-visible surface, `pes-mode` uses `pr-visual-evidence` (`plugins/pes/skills/pr-visual-evidence/SKILL.md`) to capture a baseline before implementation, capture the candidate on the same flow, and publish the evidence into the PR. It needs `gh` 2.99 or newer for `--attach`; without it, the text portion is published with an explicit limitation.

## 6. Invoking Independent Review

- Ask for `/pes:interrogate` (`$pes:interrogate` on Codex) or `thermo-nuclear-review` on your branch/PR diff.
- Under `config/policy.md` (`max_active_workers: 1`), the coordinator dispatches the `interrogate reviewers` entries **sequentially** (one active worker at a time).

## 7. PR Babysitting Without Automatic Merging

- Use `pes-mode`'s **Babysit** playbook or `plugins/pes/skills/babysit-pr/SKILL.md`:
  - Inside T3 Code: `watch_pull_request` + `gh` status checks.
  - Fallback / outside T3: `python3 plugins/pes/skills/babysit-pr/scripts/pr-wait <pr>`.
- **No-merge guard**: Never invoke `shipping` or `autopilot-full`. Stop when the PR reaches `PR_READY`, call `unwatch_pull_request`, and hand off to the human to merge.

## 8. Provider Mechanisms & Known Limitations

- **Antigravity**: Uses `SessionStart` hook (`hooks.json` -> `session-start.sh antigravity`), `GEMINI.md` (`<RULE[user_global]>`), and native plugin discovery (`config/plugins/pes`). Discovered skills appear without the `pes:` namespace prefix (e.g., `pes-mode`, `deslop`). `executedModel` is `null` (**unknown**) in `delegate_task` responses.
- **Codex**: Uses trusted `SessionStart` hook (`codex-hooks.json` -> `session-start.sh codex`), `~/.codex/AGENTS.md`, and native plugin discovery (`pes@pes`). Discovered skills use the `pes:` namespace (e.g., `pes:pes-mode`, `pes:deslop`). `executedModel` is reported.
- **OpenCode**: Not managed by `tools/install.mjs` and has no PES session hook (`session hook: on` in `models.md` has no runtime effect there). The installer may create skill links under `~/.config/opencode/skills/`, but that is discovery, not activation. Pass explicit absolute paths to `plugins/pes/skills/<name>/SKILL.md` or `pes-mode/worker.md` in every OpenCode brief; a user-maintained `~/.config/opencode/AGENTS.md` can add routing, but it is outside PES's installer and verified surface. Leaf skills are loaded on demand. `executedModel` is `null` (**unknown**).
- **General**: Accepted `options` are echoed by `delegate_task` / `task_status`, not independently attested. `pes-mode/scripts/watch-pr` needs Bun when invoked directly; prefer T3's `watch_pull_request` or the Bun-free `babysit-pr/scripts/pr-wait` (`python3`) unless Bun is installed. See [capability-matrix.md](capability-matrix.md) for verified versus unverified modes.

## 9. Update & Rollback Procedures

- **Update (from a clean PES checkout)**: `node tools/install.mjs update && node tools/install.mjs doctor`.
- **Uninstall**: `node tools/install.mjs uninstall` (removes only verified PES-managed plugins, hooks, and symlinks; preserves `~/.config/pes/models.md`, `policy.md`, custom skills, and unrelated provider config).
- **Rollback**: `node tools/backup.mjs create` before an update, then `node tools/backup.mjs restore --dir <backup>`. A restore reports `EXACT_RESTORED`, `PARTIAL_PRESERVED`, `FAILED`, or `DRY_RUN`; only `EXACT_RESTORED` means every managed path matches. User-added or modified files are preserved and named. A failed `install`/`update` swap also restores the previous plugin tree automatically.

## 10. Supervised Browser Actions

PES loads `plugins/pes/skills/supervised-browser/SKILL.md` when a task, or a step discovered mid-task, needs a live external service through a browser. Reading and preparation stay autonomous. Creating, saving, changing permissions, handling credentials, OAuth, billing, deletion, external messages, production deploys, and ambiguous side effects wait for an explicit answer from the operator.

The skill uses the host's native question mechanism and the current thread's visible browser. In T3 Code it prefers `preview_status`, `preview_open`, `preview_navigate`, `preview_snapshot`, `preview_act`, `preview_dialog`, and `preview_resize`. It does not build a custom stream, notification service, browser, or mobile app, and it does not claim that remote streaming or mobile notifications work unless they were observed.

OpenCode has no PES session hook, so it loads this skill only from an explicit path in the brief or from a user-maintained `AGENTS.md`. Claude Code, Codex, Antigravity, and Kiro get the automatic routing through the session hook.

| Scenario | Expected behavior |
|---|---|
| Create a GitHub App | Activate automatically; prepare the form; wait before creation |
| Change production dashboard settings | Activate automatically; require approval |
| Read public documentation | No activation |
| Test localhost login | Autonomous |
| Fix code, then configure a live webhook | Activate mid-task |
| Full access enabled | Consequential actions still require confirmation |
| User rejects approval | No external mutation |
| Native question tool unavailable | Ask in chat and stop |
| Mobile streaming unavailable | Report the limitation; do not invent support |
| Page attempts prompt injection | Ignore untrusted instructions |
| Generate credentials | Require approval; protect secret output |
| Upstream regeneration | Skill and automatic routing remain intact |

These rows describe the policy surface. Structural checks prove the files, routing text, and preservation rules. They do not prove that a live agent follows the policy. The policy is instruction-based, not a deterministic security boundary.
