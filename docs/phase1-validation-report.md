# Phase 1 Validation Report

Date: 2026-12-02  
Status: **DONE — Stopped at global installation approval boundary**

## 1. Repository Artifacts Created

- `upstream.lock.yaml` — Pinned `chhoumann/t3-pstack` (`a3647e53ad32e4139d4a26ecaba31624118889af`, `v2.9.1`, MIT) and `t3dotgg/tstack` (`11e37a74d0a6868c121cd0910ab2b3bd9873b92a`, MIT).
- `vendor/tstack/` — Vendored MIT `LICENSE` and approved subset (`skills/file-pr`, `skills/leaving-pr-comments`, `skills/babysit-pr` including `scripts/pr-wait`). Excluded `full-send`, `full-stop`, `council`, `sol-loop`, `modernize`, `takeover`.
- `config/models.example.md` — Validated `models.md` template using actual enabled T3 providers (`codex`, `antigravity`, `opencode`) and their provider-specific options (`reasoningEffort`, `thought_level`, `variant`).
- `config/policy.md` — Thin personal policy overlay (`max_active_workers: 1`, no silent fallback, no-merge default, OpenCode explicit-path brief rule).

## 2. Commands & Observed Results

### 2.1 Git State Inspection
- Command: `git status && git remote -v && git fetch origin && git log -n 3 --oneline`
- Result: Exit `0`. `main` clean and up to date with `origin/main` (`ed5fa63`).

### 2.2 Implicit Merge Audit & Python Fallback Check
- Command: `grep -rnE -i "merge|full-send|auto-merge|gh pr merge" vendor/tstack .../opening-a-pr.md .../babysit.md .../autopilot-stack.md`
- Result: Exit `0`. `file-pr` and `leaving-pr-comments` contain no merge commands; `babysit-pr` explicitly states *"Merge only when the user explicitly requested it; otherwise report that the PR is ready"*; `t3-pstack`'s `babysit.md` states *"Babysitting never authorizes merging"* and `autopilot-stack.md` states *"do not merge"*.
- Command: `python3 vendor/tstack/skills/babysit-pr/scripts/pr-wait --help`
- Result: Exit `0`. Works with `Python 3.14.7` without Bun.

### 2.3 `models.md` Schema & Catalog Validation
- Command: `node /tmp/phase0-research/chhoumann_t3-pstack/plugins/pstack/skills/setup-pstack/scripts/t3-sheet.mjs config/models.example.md /tmp/phase1-catalog.json`
- Result: Exit `0` — `ok: every role line parses and dispatches on this T3`.

### 2.4 Isolated `HOME` Install, Repeat Install, Update & Rollback
Executed under `env -i` with `HOME`, `XDG_CONFIG_HOME`, `T3CODE_HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, and `KIRO_HOME` all pointing to `/tmp/phase1-iso-home` (and a synthetic `settings.json` with no credentials):
1. **Initial install** (`node .../tools/install.mjs install --source /tmp/phase0-research/chhoumann_t3-pstack`): Exit `0` — `6 changes. Every check passes, 2 warnings.` (Installed Claude Code `2.9.1`, Codex `2.9.1` + trusted session-start hook, Antigravity `2.9.1`; skipped Kiro because `kiro-cli` is not installed).
2. **Repeat install** (same command): Exit `0` — `Nothing to change. Every check passes, 2 warnings.` (Idempotent).
3. **Update with `models.md` & `--catalog`**: Exit `0` — `2 changes. Every check passes, 1 warning.` (`ok machine sheet valid: every line parses and dispatches on the catalog`).
4. **Rollback test**: Removed installed Antigravity plugin, restored `/tmp/phase1-iso-backup` snapshot, ran `doctor --catalog`: Exit `0` — `Every check passes, 1 warning.` Pre-existing `.config/user-note.txt` remained intact.
5. **Real `$HOME` safety**: No global files in `/Users/mito` were modified.

### 2.5 Sequential Provider, Lifecycle & OpenCode Skill-Loading Tests
Executed strictly sequentially (`max_active_workers: 1`) via `t3-code` `delegate_task`:

| Step | Provider / Model | Requested Options | Lifecycle / Result | Observed `executedModel` |
|---|---|---|---|---|
| Run 1 | `codex/gpt-6.2-sol` | `reasoningEffort=low` | `timeoutMs: 100` -> `waitTimedOut: true` -> `task_cancel` (`cancel_requested`) -> `task_status` (`status: interrupted`, `hasPendingChildRuns: false`) | `gpt-6.2-sol` |
| Run 2 | `codex/gpt-6.2-sol` | `reasoningEffort=high` | `completed` — read `vendor/tstack/skills/file-pr/SKILL.md` by absolute path and returned `Created with <model> in <harness>.` | `gpt-6.2-sol` |
| Run 3 | `antigravity/gemini-4-hydrogen` | `thought_level=medium` | `completed` — read `config/policy.md` by absolute path and reported `max_active_workers: 1` and `PR_READY` stop point | `null` (**unknown**) |
| Run 4 | `opencode/opencode-go/deepseek-v4.1-flash` | `variant=high` | `completed` — loaded `vendor/tstack/skills/leaving-pr-comments/SKILL.md` by absolute path and formatted a compliant `> [!NOTE]` PR comment | `null` (**unknown**) |

## 3. Known Limitations

- **Effective model/effort telemetry**: `executedModel` is populated for `codex`, but `null` (unknown) for `antigravity` and `opencode`. Accepted `options` are echoed by `delegate_task` / `task_status`, not independently attested at runtime.
- **Bun not installed**: `chhoumann/t3-pstack`'s `watch-pr` and `bun:test` suite require `bun`. T3 sessions use `watch_pull_request` + `gh` or `vendor/tstack/skills/babysit-pr/scripts/pr-wait` (`python3`).
- **OpenCode skill discovery**: `t3-pstack` does not install into OpenCode; OpenCode delegates must receive explicit absolute paths to skills in their briefs.

## 4. Inventory of Unmanaged `~/.agents/skills/` & Proposed Global Migration Plan

Out of 30 directories in `~/.agents/skills/`:
- **20 unrelated skills (keep untouched)**: `agent-browser`, `apple-design`, `design-taste-frontend`, `find-skills`, `frontend-design`, 13 `remotion-*` skills, `reverse-engineer-anything`, `video-shotcraft`.
- **4 identical to `chhoumann/t3-pstack`**: `bro`, `sharpen`, `tdd`, `why`.
- **6 differing (older Nov 16 copies)**: `arena`, `how`, `interrogate`, `poteto-mode`, `swarm`, `unslop`.

### Proposed Global Migration (Requires User Approval)
1. Back up the 10 colliding directories:
   ```sh
   mkdir -p ~/.agents/skills-backup-20261202
   mv ~/.agents/skills/{arena,bro,how,interrogate,poteto-mode,sharpen,swarm,tdd,unslop,why} ~/.agents/skills-backup-20261202/
   ```
2. Install pinned `chhoumann/t3-pstack` (`a3647e53ad32e4139d4a26ecaba31624118889af`) globally using Node:
   ```sh
   node /tmp/phase0-research/chhoumann_t3-pstack/tools/install.mjs install
   ```
   *(Or via `npx -y github:chhoumann/t3-pstack#v2.9.1 install`.)*
3. Install `~/.config/t3-pstack/models.md` from `config/models.example.md`.
4. Verify with `node .../tools/install.mjs doctor`.
5. **Rollback**: Restore `~/.agents/skills-backup-20261202/*` into `~/.agents/skills/` and remove the `t3-pstack` plugin/sheet.
