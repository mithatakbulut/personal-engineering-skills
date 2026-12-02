# Personal Engineering Skills — Usage Guide

Quick reference for the installed `chhoumann/t3-pstack` (`v2.9.1`) + `tstack` subset + personal policy overlay (`config/policy.md`).

## 1. Available Skills & Invocation Syntax

| Harness | Primary Workflow & `t3-pstack` Skills | Complementary `tstack` PR Skills |
|---|---|---|
| **Antigravity** (T3 Coordinator) | `/poteto-mode`, `/setup-pstack`, `/deslop`, `/fix-ci`, `/fix-merge-conflicts`, `/get-pr-comments`, `/make-pr-easy-to-review`, `/what-did-i-get-done` | Reference by name or path: `vendor/tstack/skills/{file-pr,leaving-pr-comments,babysit-pr}/SKILL.md` |
| **Codex** | `$t3-pstack:poteto-mode`, `$t3-pstack:setup-pstack`, `$t3-pstack:interrogate`, `$t3-pstack:arena`, `$t3-pstack:swarm` | `$file-pr`, `$leaving-pr-comments`, `$babysit-pr` |
| **OpenCode** | Pass explicit absolute paths to `t3-pstack` `SKILL.md` / `worker.md` in `delegate_task` briefs | `file-pr`, `leaving-pr-comments`, `babysit-pr` (discovered in `~/.config/opencode/skills/`) |

*(Note: `poteto-mode` also routes internally to 67 skills including `architect`, `tdd`, `how`, `why`, `blast-radius`, `create-verification-skill`, `thermo-nuclear-review`, and 24 `principle-*` leaves.)*

## 2. Starting an Issue-to-PR Workflow in a Fresh T3 Session

1. Open a T3 Code thread in your target repository.
2. Start with `/poteto-mode` (Antigravity) or `$t3-pstack:poteto-mode` (Codex) and name the issue or task plus a verifiable done condition:
   ```text
   /poteto-mode Fix GitHub issue #42. Stop at a verified, merge-ready PR (PR_READY) using file-pr style.
   ```
3. The coordinator automatically loads the Personal Engineering Policy (`GEMINI.md` / `AGENTS.md`), which enforces:
   - `max_active_workers: 1` (serial delegation)
   - No silent model or effort fallback
   - Stop at `PR_READY` (no auto-merge)

## 3. Current Model & Effort Assignments (`~/.config/t3-pstack/models.md`)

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

- **Interactive**: Run `/setup-pstack` (Antigravity) or `$t3-pstack:setup-pstack` (Codex) in a T3 thread. It queries `orchestrator_capabilities` and updates `~/.config/t3-pstack/models.md`.
- **Manual**: Edit `~/.config/t3-pstack/models.md` (keep `config/models.example.md` in sync if desired) and validate with `t3-sheet.mjs` against a live `orchestrator_capabilities` catalog. Never use `claudeAgent/*` while `claudeAgent` is disabled in T3.

## 5. Initializing Project-Specific Verification

- In a new or unverified repository, ask the coordinator to run `/create-verification-skill` (or read `plugins/pstack/skills/create-verification-skill/SKILL.md`).
- When the app's behavior or feature map drifts, run `/maintain-verification-skill`.

## 6. Invoking Independent Review

- Ask for `/interrogate` (`$t3-pstack:interrogate` on Codex) or `thermo-nuclear-review` on your branch/PR diff.
- Under `config/policy.md` (`max_active_workers: 1`), the coordinator dispatches the `interrogate reviewers` entries **sequentially** (one active worker at a time) rather than in parallel.

## 7. PR Babysitting Without Automatic Merging

- Use `poteto-mode`'s **Babysit** playbook or `vendor/tstack/skills/babysit-pr/SKILL.md`:
  - Inside T3 Code: `watch_pull_request` + `gh` status checks.
  - Fallback / outside T3: `python3 /Users/mito/Desktop/personal-engineering-skills/vendor/tstack/skills/babysit-pr/scripts/pr-wait <pr>`.
- **No-merge guard**: Never invoke `shipping` or `autopilot-full`. Stop when the PR reaches `PR_READY`, call `unwatch_pull_request`, and hand off to the human to merge.
- Use `vendor/tstack/skills/file-pr/SKILL.md` for PR descriptions and `leaving-pr-comments/SKILL.md` for `> [!NOTE]` bot/agent comment attribution.

## 8. Known Limitations

- `executedModel` is reported by T3 for `codex`, but `null` (**unknown**) for `antigravity` and `opencode`. Accepted `options` are echoed, not independently attested.
- `bun` is not installed, so `t3-pstack`'s `watch-pr` script is unused; rely on `watch_pull_request` + `gh` or `tstack`'s Python `pr-wait`.
- OpenCode is not managed by `t3-pstack`'s installer; always pass explicit absolute paths to `t3-pstack` skills in OpenCode `delegate_task` briefs.

## 9. Update & Rollback Procedures

- **Update**: Review upstream changes first, bump pins in `upstream.lock.yaml`, test in an isolated `HOME`, then run `npx -y github:chhoumann/t3-pstack#<tag> update` and `doctor`.
- **Rollback**: Restore from `/Users/mito/.t3-pstack-migration-backup-20261202-2008` using the verified commands in `docs/global-installation-report.md` (Section 7).
