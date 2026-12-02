# Personal Engineering Policy Overlay

Applies on top of `chhoumann/t3-pstack` (`poteto-mode`) and the vendored `tstack` subset (`vendor/tstack`).

## 1. Serial Execution & Single Active Worker

- `max_active_workers: 1` by default. Never run parallel `arena`, `swarm`, or multi-reviewer `interrogate` fan-outs unless the user explicitly asks for parallel execution.
- When using `interrogate` or `arena` in strict serial mode, dispatch one entry from `~/.config/t3-pstack/models.md` at a time and wait for terminal completion before dispatching the next.
- Never silently substitute a model or effort level when `delegate_task` rejects a target (`model_unavailable` or disabled provider). Report the exact error and stop.
- Record `requested` (`providerInstanceId`, `model`, `options`) and `observed` (`executedModel`, `options`) for every delegated task. Mark `executedModel: null` as `unknown` (observed on Antigravity and OpenCode).

## 2. No-Merge Default

- Default stop point is a verified, merge-ready PR (`PR_READY`).
- Never merge a PR, enable auto-merge, enter a merge queue, or push directly to the default branch.
- Do not invoke `poteto-mode` playbooks that merge (`shipping`, `autopilot-full`); use `opening-a-pr`, `babysit`, or `autopilot-stack` instead.
- Always call `unwatch_pull_request` before handing off to the user.

## 3. Complementary `tstack` Subset

- Use `vendor/tstack/skills/file-pr/SKILL.md` for problem-first PR descriptions and REST fallback on GraphQL rate limits.
- Use `vendor/tstack/skills/leaving-pr-comments/SKILL.md` for `> [!NOTE]` attribution on agent-authored PR comments.
- Use `watch_pull_request` + `gh` inside T3 Code; use `vendor/tstack/skills/babysit-pr/scripts/pr-wait` (`python3`) when outside T3 or as a Bun-free fallback.

## 4. OpenCode & Cross-Harness Skill Loading

- OpenCode (`opencode`) is not managed by `t3-pstack`'s installer. Always pass explicit absolute paths to any `SKILL.md` or `worker.md` in the `delegate_task` brief when targeting OpenCode.
