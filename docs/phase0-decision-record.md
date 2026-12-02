# Phase 0 Decision Record — Discovery & Feasibility

Date: 2026-12-02  
Status: **DONE** (Phase 0 only; no global installation or Phase 1 implementation performed)

## 1. Environment & Capabilities (Observed)

| Component | Observed Value | Notes |
|---|---|---|
| OS | macOS 15.7.7 (`24G720`), Darwin 24.6.0 `arm64` | `uname -a`, `sw_vers` |
| T3 Code | `serverVersion: 0.1.11` (`environmentId: 3639700a-76b6-4910-ba31-9e2f2448107e`) | `t3_environment_read` |
| Installed CLIs | `git 2.50.1`, `gh 2.96.0` (logged in as `mithatakbulut`), `node v26.5.0`, `python3 3.14.7`, `claude 2.1.226`, `codex-cli 0.172.0`, `opencode v2.4.1` | `bun` is **not installed** |
| Enabled T3 Providers | `antigravity` (`thought_level`: `low\|medium\|high\|xhigh`), `codex` (`reasoningEffort`: `low\|medium\|high\|xhigh\|max\|ultra`), `opencode` (`variant`: `low\|medium\|high\|xhigh\|max` / `none`) | `orchestrator_capabilities` |
| Disabled T3 Providers | `claudeAgent`, `cursor`, `grok`, `fx`, `kiro`, `muse`, `pi` | Reported `"Provider instance is disabled."` |

## 2. Upstream Repositories Inspected (Cloned in `/tmp/phase0-research`)

| Repository | Pinned Commit SHA | Commit Date | License | Verdict |
|---|---|---|---|---|
| `cursor/plugins` (`pstack/`) | `398a4386fc824cb5e5aa538b156fccc93c73857a` | 2026-12-01 | MIT | Conceptual upstream |
| `chhoumann/t3-pstack` | `a3647e53ad32e4139d4a26ecaba31624118889af` | 2026-12-01 | MIT (`LICENSE`, `LICENSE-cursor-team-kit`, `LICENSE-thermos`, `NOTICE.md`, `NOTICE-skills.md`) | **SELECTED** |
| `pmwoz/t3-pstack` | `5d758da9d8e96759651c7f4f64a320cc4edcf0e8` | 2026-12-02 | MIT | Rejected (Claude/Codex only; no Antigravity; `tools/*.ts` require Bun) |
| `mariusflorescu/pstack-t3` | `cdb933132dad52ff1fc94e3d58648aa1435ce8cd` | 2026-10-28 | MIT | Rejected (stale upstream `c742dd61`; Claude/Codex only; no Antigravity; Bun required) |
| `t3dotgg/tstack` | `11e37a74d0a6868c121cd0910ab2b3bd9873b92a` | 2026-11-11 | MIT (`LICENSE`) | **SELECTED SUBSET** |

### Why `chhoumann/t3-pstack` Was Selected
1. **Supports our active T3 providers**: Installs into Antigravity's private T3 profile (`~/.t3/userdata/providers/antigravity/<sha256>/config/plugins/t3-pstack` with `hooks.json`), Codex (`~/.codex`), and Claude Code (`~/.claude`). Neither `pmwoz/t3-pstack` nor `mariusflorescu/pstack-t3` supports Antigravity.
2. **Node-compatible installer & doctor**: `node tools/install.mjs doctor` ran cleanly on Node `v26.5.0` with zero modifications and inspected `~/.t3/userdata/settings.json` accurately.
3. **Fresh upstream sync**: Synced to `cursor/plugins` `eb55343ae3a4756eb49fee9367d1e870992414b4` (2026-12-01), includes 67 skills (including 24 `principle-*` leaves, `setup-pstack`, `interrogate`, `arena`, `swarm`, `deslop`, `thermo-nuclear-review`, `create-verification-skill`, `maintain-verification-skill`) and 4 agents.
4. **Known limitation**: Its `watch-pr` script (`#!/usr/bin/env bun`) and `tests/*.test.mjs` (`bun:test`) require `bun`, which is not installed. In T3 Code, `babysit` uses `watch_pull_request` + `gh` by default, and `tstack`'s Python 3 `pr-wait` covers non-T3/fallback PR waiting without Bun.

### Selected `tstack` Subset (No-Merge Safe)
- **Adopt**:
  - `file-pr` — problem-first PR descriptions, GraphQL rate-limit REST fallback, model/harness attribution.
  - `leaving-pr-comments` — consistent `> [!NOTE]` attribution callout for agent-authored PR comments.
  - `babysit-pr` — specifically its Python 3 `scripts/pr-wait` fallback (works with `python3 3.14.7`, no Bun needed) and rate-limit guidance.
- **Exclude**:
  - `full-send` (autonomous merge), `full-stop` (depends on `full-send`), `council` & `sol-loop` (redundant with `t3-pstack`'s `interrogate` / `arena` / `thermo-nuclear-review`).

## 3. Skill Discovery, Paths & Collisions (Observed)

`node /tmp/phase0-research/chhoumann_t3-pstack/tools/install.mjs doctor` reported:
- **Unmanaged collisions in `~/.agents/skills/`**:
  - Exact copies of plugin skills: `bro`, `sharpen`, `tdd`, `why`
  - Same-name older skills (from Nov 16): `arena`, `how`, `interrogate`, `poteto-mode`, `swarm` (+1 more)
  - These will shadow/coexist beside plugin skills on Codex until the user approves cleaning or archiving them.
- **OpenCode**: `opencode` is enabled in T3 (`orchestrator_capabilities`) and reads `~/.config/opencode/skills` (currently holds `pr-visual-evidence`, `secret-intake`, `usage-analyst`). `chhoumann/t3-pstack` does not install into OpenCode; OpenCode children must receive explicit skill file paths in their `delegate_task` brief.
- **Cross-directory skill discovery test**: An Antigravity child (`antigravity/gemini-4-hydrogen`, `thought_level: medium`) read `/tmp/phase0-smoke-repo/.agents/skills/phase0-ping/SKILL.md` by absolute path and returned `SKILL_DISCOVERED_OK`, confirming that `phase0-ping` is not pre-loaded across directories and absolute-path pointers in briefs work reliably.

## 4. T3 Delegation & Lifecycle Validation (Observed)

All checks ran against live `t3-code` MCP tools:
1. **Codex child (`codex/gpt-6.2-sol`, `reasoningEffort: low`)**: Completed (`PONG`), returned `executedModel: "gpt-6.2-sol"`, `options: [{"id": "reasoningEffort", "value": "low"}]`.
2. **Antigravity child (`antigravity/gemini-4-hydrogen`, `thought_level: low` & `medium`)**: Completed (`PONG` / `SKILL_DISCOVERED_OK`), returned `executedModel: null`, `options: [{"id": "thought_level", "value": "..."}]`.
3. **OpenCode child (`opencode/opencode-go/deepseek-v4.1-flash`, `variant: low`) with `timeoutMs: 100`**: Returned `waitTimedOut: true`, `status: "starting"`, `workState: "working"`, and `next` instruction; completed (`PONG`) ~4s later; `task_status` confirmed `workState: "result_available"`, `executedModel: null`.
4. **Live `task_cancel` (`codex/gpt-6.2-sol`, `mode: async`)**: `task_cancel` returned `status: "interrupted"`; `task_status` confirmed `status: "interrupted"`, `workState: "result_available"`, `hasPendingChildRuns: false`, `latestTerminalStatus: "interrupted"`.
5. **Invalid model rejection (`codex/nonexistent-model-phase0`)**: Failed loudly with `OrchestratorMcpFailure` (`code: "model_unavailable"`), confirming no silent fallback.
6. **Worktree status**: `t3_worktree_status` returned `attached: false`, `branch: "main"`. Note: this repo currently has no commits (`git log` exits 128); an initial commit is required before `delegate_task` with `isolation: "worktree"` can resolve a parent commit.

### Capability Gaps Identified
- `executedModel` is `null` for `antigravity` and `opencode` (only `codex` reports it).
- Effective reasoning effort (`thought_level` / `variant` / `reasoningEffort`) is echoed as accepted `options`, not independently attested at runtime.
- `claudeAgent` is disabled in this T3 environment; `chhoumann/t3-pstack`'s default `models.md` references `claudeAgent/*` and must be configured via `/t3-pstack:setup-pstack` (or `~/.config/t3-pstack/models.md`) to use enabled providers (`antigravity`, `codex`, `opencode`).
- `bun` is not installed, so `t3-pstack`'s `watch-pr` and `bun test` suite cannot run without either installing `bun` or using `watch_pull_request` + `tstack/skills/babysit-pr/scripts/pr-wait`.

## 5. What We Will NOT Build
- No custom agent runtime, daemon, database, web UI, or second model-routing YAML (use `~/.config/t3-pstack/models.md`).
- No competing master workflow; use `poteto-mode` with a thin personal policy overlay (`max_active_workers: 1`, `no-merge` default, explicit `models.md` targets).

## 6. Phase 1 Checklist (Next)
1. Make an initial commit in `personal-engineering-skills` (`docs/` + `README.md` + `upstream.lock.yaml` pin manifest).
2. Review and resolve (with user approval) the existing unmanaged skill copies in `~/.agents/skills/` (`bro`, `sharpen`, `tdd`, `why`, `arena`, `how`, `interrogate`, `poteto-mode`, `swarm`).
3. Test `chhoumann/t3-pstack` installation in an isolated `HOME` first, then install globally with user approval and verify with `doctor`.
4. Copy/adapt the minimal `tstack` subset (`file-pr`, `leaving-pr-comments`, `babysit-pr` `pr-wait`) with MIT attribution.
5. Configure `~/.config/t3-pstack/models.md` for enabled providers (`antigravity`, `codex`, `opencode`) using `/t3-pstack:setup-pstack` or `t3-sheet.mjs`.
