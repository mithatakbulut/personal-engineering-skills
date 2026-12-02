# Personal Engineering Skills (PES) — Usage Guide

Quick reference for **PES `0.1.0`** (`plugins/pes/` + `config/policy.md`).

## 1. Available Skills & Invocation Syntax

| Harness | Primary Workflow & Core Skills | Complementary PR Skills |
|---|---|---|
| **Antigravity** (T3 Coordinator) | `/pes:pes-mode`, `/pes:pes-setup`, `/pes:pes-help`, `/pes:deslop`, `/pes:fix-ci`, `/pes:fix-merge-conflicts`, `/pes:get-pr-comments`, `/pes:make-pr-easy-to-review`, `/pes:what-did-i-get-done` | `/pes:file-pr`, `/pes:leaving-pr-comments`, `/pes:babysit-pr` |
| **Codex** | `$pes:pes-mode`, `$pes:pes-setup`, `$pes:pes-help`, `$pes:interrogate`, `$pes:arena`, `$pes:swarm` | `$pes:file-pr`, `$pes:leaving-pr-comments`, `$pes:babysit-pr` |
| **OpenCode** | Pass explicit absolute paths to `plugins/pes/skills/<name>/SKILL.md` or `pes-mode/worker.md` in `delegate_task` briefs | `file-pr`, `leaving-pr-comments`, `babysit-pr` (when linked in `~/.config/opencode/skills/`) |

*(Note: `pes-mode` routes internally to 71 bundled skills including `architect`, `tdd`, `how`, `why`, `blast-radius`, `create-verification-skill`, `maintain-verification-skill`, `pr-visual-evidence`, `thermo-nuclear-review`, and 24 `principle-*` leaves.)*

## 2. Default Engineering Workflow (Automatic Activation)

PES (`pes:pes-mode`) is the **default engineering workflow** across Antigravity, Codex, and OpenCode — no explicit `/pes:pes-mode` or `$pes:pes-mode` slash command is required.

- **Automatic activation**: Triggers when a task touches multiple files, changes a signature other files call, involves design/architecture choices, has non-trivial risk (shared contracts, auth, infra, PR/CI workflows), or is an unknown-cause bug or performance issue. Only the matching playbook and leaf skills are loaded on demand.
- **Lightweight bypass**: Simple questions, informational requests, and contained single-file/one-line edits are handled directly without loading `pes-mode` or spawning unnecessary delegates.
- **Overrides & opt-outs**: Explicit skill invocations (`/pes:<skill>`, `$pes:<skill>`) take precedence. Natural-language opt-outs (e.g., `"skip PES"`, `"no PES"`, `"without PES"`, `"just answer directly"`) disable PES routing for the request.
- **Policy & routing**: All sessions follow [config/policy.md](../config/policy.md) and `~/.config/pes/models.md` (`max_active_workers: 1` serial across all workflows, no silent model or effort fallback, `# adaptive effort: off` by default, stop at `PR_READY`). Note that these behavioral rules are instruction-based policies, whereas `tools/validate-pes.mjs` and `tools/install/*.mjs` provide deterministic structural and filesystem guarantees.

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
- **Manual**: Edit `~/.config/pes/models.md` and validate with `node plugins/pes/skills/pes-setup/scripts/t3-sheet.mjs ~/.config/pes/models.md <catalog.json>`. Never use `claudeAgent/*` while `claudeAgent` is disabled in T3.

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
- **OpenCode**: Not managed by `tools/install.mjs` plugin registries and has no `SessionStart` hook (`session hook: on` in `models.md` has no runtime effect). Automatic activation relies on `~/.config/opencode/AGENTS.md` and native skill discovery in `~/.config/opencode/skills/` (`pes-mode`, `file-pr`, `leaving-pr-comments`, `babysit-pr`). Leaf skills (e.g., `deslop`, `tdd`, `architect`) are not registered as `/slash` commands and are loaded on demand via `../<name>/SKILL.md` (or explicit absolute paths in `delegate_task` briefs). `executedModel` is `null` (**unknown**).
- **General**: Accepted `options` are echoed by `delegate_task` / `task_status`, not independently attested. `bun` is not installed, so `pes-mode/scripts/watch-pr` is unused; rely on `watch_pull_request` + `gh` or `babysit-pr/scripts/pr-wait` (`python3`).

## 9. Update & Rollback Procedures

- **Update (from a clean PES checkout)**: `node tools/install.mjs update && node tools/install.mjs doctor`.
- **Uninstall**: `node tools/install.mjs uninstall` (removes only verified PES-managed plugins, hooks, and symlinks; preserves `~/.config/pes/models.md`, `policy.md`, custom skills, and unrelated provider config).
- **Rollback**: Restore from the timestamped backup manifest recorded during migration; failed `install`/`update` swaps roll back to the previous plugin state automatically.
