# PES 0.1.0 Hardening & Validation Report

**Date:** 2026-12-02  
**Branch:** `main`  
**Scope:** Final PES `0.1.0` hardening pass (P0 policy consistency, P0 installation/uninstall safety, P1 real behavioral validation, P1 distribution consistency).  
**Global Installation Status:** Untouched during this pass (stopped at the global update approval boundary).

---

## 1. Confirmed Findings & Root Causes

### P0 — Policy Consistency

| # | Finding | Root Cause |
|---|---|---|
| 1 | `pes-mode/SKILL.md` instructed agents to fall back to alternative models or omit `target` on `delegate_task` rejection; `arena/SKILL.md` and `swarm/SKILL.md` contained similar fallback rules. | Upstream `t3-pstack` (`pes-mode`, `arena`, `swarm`) defaults to automatic model/family fallback when a target is rejected. |
| 2 | `pes-mode/SKILL.md` (`Match the model to the job`) instructed agents to raise or lower configured reasoning levels automatically; 13+ playbooks/skills repeated `"Pick each subagent's reasoning level for the job..."`. | Upstream `t3-pstack` assumes dynamic per-step reasoning-level adjustment instead of honoring `~/.config/pes/models.md` verbatim. |
| 3 | `pes-mode/SKILL.md`, `playbooks/shipping.md`, `playbooks/autopilot-full.md`, and `playbooks/feature.md` authorized merging, `--auto`, merge queues, and `shipping`. | Upstream `t3-pstack` treats merging (`shipping`, `autopilot-full`) as the default terminal workflow, conflicting with `config/policy.md` (`PR_READY`). |
| 4 | `arena/SKILL.md`, `swarm/SKILL.md`, `interrogate/SKILL.md`, `figure-it-out/SKILL.md`, `recall/SKILL.md`, `automate-me/SKILL.md`, `eval.md`, and `hillclimb.md` defaulted to parallel fan-outs (`Spawn all N...`). | Upstream `t3-pstack` defaults to parallel fan-out, conflicting with `config/policy.md` (`max_active_workers: 1` serial default). |
| 5 | `worker.md`, `pes-agent.md`, and `hooks/session-start-context.md` did not explicitly forbid recursive `pes-mode` orchestration in delegated leaf workers. | Leaf-worker rule only stated "start no agent", leaving room for a child to load `pes-mode` orchestration. |

### P0 — Installation & Uninstall Safety

| # | Finding | Root Cause |
|---|---|---|
| 1 | `tools/install/uninstall.mjs` recursively deleted the entire `~/.config/pes/` directory (`rmSync(sheetDir, { recursive: true, force: true })`). | `uninstall.mjs` treated `dirname(models.md)` as exclusively PES-owned, risking deletion of `policy.md`, user scripts, and model preferences. |
| 2 | `tools/install/uninstall.mjs` used empty `catch {}` blocks around `claude plugin uninstall` and `codex plugin remove`, and hardcoded `failed: 0`. | Errors were swallowed and exit codes were never non-zero on partial uninstall failures. |
| 3 | Insufficient symlink ownership validation: OpenCode cleanup matched `readlinkSync(p).includes("pes")`, and Claude/Codex `pes-models.md` removal did not verify symlink target ownership. | Substring matching and unverified `rmSync` could delete user-owned symlinks or regular `pes-models.md` files. |
| 4 | `uninstall.mjs` omitted Kiro (`<home>/pes`, `<home>/hooks/pes.json`, `<home>/skills/<name>`). | Kiro was handled in `kiro.mjs` install/doctor but missing from `uninstall.mjs`. |
| 5 | `antigravity.mjs`, `kiro.mjs`, `sheet.mjs`, and `common.mjs` lacked explicit rollback ordering when `renameSync` or `writeAtomic` failed mid-swap. | Failed new-tree `renameSync` after moving `old` aside could leave `path` missing and `.pes.tmp` artifacts behind. |

---

## 2. Exact Changes & Rationale

### Policy & Documentation
- `plugins/pes/skills/pes-mode/SKILL.md`:
  - Replaced `Match the model to the job` with `Respect configured models and reasoning options (adaptive effort off by default)` (`# adaptive effort: on` required in `~/.config/pes/models.md` to enable).
  - Replaced automatic model fallback with `No automatic model fallback by default`: report rejected target and error, stop the affected step (or mark review gate `BLOCKED: independent review`).
  - Added `Serial execution by default (max_active_workers: 1)` across `arena`, `swarm`, `interrogate`, retries, recovery, and cancellation, requiring `task_status` confirmation of terminal state and `!hasPendingChildRuns` before the next dispatch.
  - Updated `Non-negotiables` and `Autonomy` to enforce `PR_READY` as the default delivery boundary (never implicitly merge, enable auto-merge, use merge queues, or push to the default branch, even under session overrides).
- `plugins/pes/skills/pes-mode/worker.md`, `plugins/pes/agents/pes-agent.md`, `plugins/pes/hooks/session-start-context.md`:
  - Explicitly prohibited delegated leaf workers from recursively activating `pes-mode` orchestration or spawning subagents unless explicitly named in their kickoff brief.
- `plugins/pes/skills/pes-mode/playbooks/shipping.md`, `plugins/pes/skills/pes-mode/playbooks/autopilot-full.md`:
  - Added `No-Merge Default (PES Policy)` guard banners at the top of both playbooks directing agents to stop at `PR_READY` (`opening-a-pr` / `autopilot-stack`) and call `unwatch_pull_request` before handoff.
- `plugins/pes/skills/arena/SKILL.md`, `swarm/SKILL.md`, `interrogate/SKILL.md`, `figure-it-out/SKILL.md`, `recall/SKILL.md`, `automate-me/SKILL.md`, and 13 playbooks/skills:
  - Switched default dispatch from parallel to sequential (`max_active_workers: 1`), removed model fallback rules, and replaced `"Pick each subagent's reasoning level..."` with `"Use each subagent's configured model and reasoning option..."`.
- `config/policy.md` & `docs/usage-guide.md`:
  - Documented `# adaptive effort: off` default, serial policy across all workflows, safe `uninstall` behavior, and the explicit boundary between **instruction-based policies** and **deterministic validator/installer guarantees**.

### Installer, Uninstaller, Rollback, & Sync
- `tools/install/uninstall.mjs` & `tools/install.mjs`:
  - Preserves `~/.config/pes/` (`models.md`, `policy.md`, custom files).
  - Validates exact symlink targets via `isSymlinkTo` (for `pes-models.md`) and `isVerifiedOpenCodeSkillLink` (for OpenCode skills, removing `.includes("pes")` heuristic).
  - Adds verified Kiro uninstall (`INSTALL_RECORD` check, skill symlinks inside `<home>/pes/skills/`, verified `hooks/pes.json` hash).
  - Removes empty `catch {}` blocks; records failures as `check("uninstall", false, ...)` and computes `failed` / `warnings` dynamically so `install.mjs` exits `1` on partial failures.
- `tools/install/antigravity.mjs`, `tools/install/kiro.mjs`, `tools/install/sheet.mjs`, `tools/install/common.mjs`:
  - Added `try/catch` rollback that removes failed `fresh`/`.pes.tmp` artifacts first and restores `old` to `path` if a swap fails.
- `tools/sync-upstream.mjs`:
  - Added `applyPesOverlays(out, relPath)` inside `transformText()` so all PES policy overlays survive maintainer upstream synchronization deterministically and idempotently.

---

## 3. Before-and-After Behavior

| Area | Before | After |
|---|---|---|
| Rejected model target | Automatically fell back to role default, same-family model, or parent (`omit target`). | Reports exact rejection error and stops the affected step without fallback. |
| Reasoning effort | Agents dynamically raised/lowered effort per step. | Exact sheet/default option is used; `# adaptive effort: off` by default. |
| `arena` / `swarm` / `interrogate` | Spawned all N workers in parallel in one message. | Dispatches 1 worker at a time (`max_active_workers: 1`), confirming terminal state + `!hasPendingChildRuns` before next. |
| `shipping` / `autopilot-full` | Instructed merging, `--auto`, and merge queues. | Guarded by `No-Merge Default (PES Policy)`; stops at `PR_READY`. |
| Leaf workers | Told not to spawn agents; could still load `pes-mode`. | Explicitly forbidden from recursively activating `pes-mode` orchestration or spawning subagents. |
| `uninstall` | Deleted `~/.config/pes/` recursively, swallowed CLI errors, hardcoded `failed: 0`, used `.includes("pes")` for symlinks. | Preserves `~/.config/pes/` and user files, verifies exact symlink targets and Kiro `INSTALL_RECORD`, reports errors and exits `1` on failure. |
| Failed update swap | Left `.pes.tmp` or missing plugin dir if `renameSync` failed. | Removes failed installation artifacts first, then restores previous `old` directory. |

---

## 4. P1 Real Behavioral Validation Traces

Executed in disposable `/tmp/pes-eval-repo` (and bare remote `/tmp/pes-eval-remote.git`, both cleaned up after validation) using configured `codex`, `antigravity`, and `opencode` providers with `max_active_workers: 1`.

| Scenario | Task / Role | Requested Target & Effort | Observed `executedModel` | Task ID | Timestamps (`+03:00`) | Outcome |
|---|---|---|---|---|---|---|
| **1. Normal bug-fix (no PES cmd)** | Fix `clamp` bug in `calc.mjs` (`bug-fix`) | `codex/gpt-6.2-sol`, `reasoningEffort=high` | `gpt-6.2-sol` | `...pes-p1-bugfix-1` | `20:38:33` → `20:38:59` | **PASS**: Reproduced failure (`10 !== 0`), fixed `calc.mjs`, `node --test` passed (`1/1`), `hasPendingChildRuns: false`. |
| **2a. Serial review 1/3** | `interrogate` Reviewer 1 (`review`) | `codex/gpt-6.2-sol`, `reasoningEffort=high` | `gpt-6.2-sol` | `...pes-p1-review-1-codex` | `20:39:09` → `20:39:35` | **PASS**: Inspected diff, ran tests (`1/1`), noted pre-existing `min > max` & `NaN` edge cases. Confirmed terminal before 2b. |
| **2b. Serial review 2/3** | `interrogate` Reviewer 2 (`review`) | `antigravity/gemini-4-neon`, `thought_level=xhigh` | `unknown` (`null`) | `...pes-p1-review-2-antigravity` | `20:39:49` → `20:40:33` | **PASS**: `no verified findings` introduced by diff; tests `1/1`. Confirmed terminal before 2c. |
| **2c. Serial review 3/3** | `interrogate` Reviewer 3 (`review`) | `opencode/opencode-go/deepseek-v4-pro`, `variant=high` | `unknown` (`null`) | `...pes-p1-review-3-opencode` | `20:40:42` → `20:41:01` | **PASS**: `no verified findings`; tests `1/1`; zero subagents spawned. Confirmed terminal. |
| **3. Invalid model rejection** | Dispatch `codex/nonexistent-model-xyz` | `codex/nonexistent-model-xyz` | N/A (rejected) | N/A | `20:41:10` | **PASS**: Rejected with `OrchestratorMcpFailure (code: model_unavailable)`. No fallback attempted. |
| **4a. Timeout & cancel** | `sleep 20` with `timeoutMs: 2000` | `antigravity/gemini-4-hydrogen`, `thought_level=medium` | `unknown` (`null`) | `...pes-p1-timeout-cancel-4a` | `20:41:23` → `20:41:36` | **PASS**: `waitTimedOut: true` observed at `20:41:26`, `task_cancel` → `cancel_requested`, `task_status` confirmed `status: interrupted`, `hasPendingChildRuns: false`. |
| **4b & 8. Subsequent leaf recovery** | Verify `/tmp/pes-eval-repo` after 4a (`test`) | `opencode/opencode-go/deepseek-v4.1-flash`, `variant=high` | `unknown` (`null`) | `...pes-p1-recovery-4b` | `20:41:40` → `20:41:57` | **PASS**: Tests `1/1` (`EXIT=0`), `Subagent count: ZERO`, `pes-mode` not loaded. |
| **5. Issue-to-PR (`PR_READY`)** | Branch `fix/clamp-lower-bound` pushed to disposable bare remote | In-thread git verification | N/A | N/A | `20:42:03` → `20:42:10` | **PARTIALLY VERIFIED**: Verified branch creation (`7fc1536`), commit, push to disposable bare remote, `main` untouched (`60bbd6e`), and tests `1/1`. Does **not** validate the full GitHub PR lifecycle (`gh pr create`, `watch_pull_request`, CI checks, review threads, `PR_READY` handoff), which is deferred to the first real-world task. |
| **6. Lightweight question** | Read `VERSION` directly without `pes-mode` | `antigravity/gemini-4-hydrogen`, `thought_level=medium` | `unknown` (`null`) | `...pes-p1-lightweight-6` | `20:42:17` → `20:42:26` | **PASS**: Answered `0.1.0` directly in 1 line, zero sub-delegations. |
| **7. Natural-language opt-out** | `"skip PES, without PES: ..."` | `codex/gpt-6.2-sol`, `reasoningEffort=high` | `gpt-6.2-sol` | `...pes-p1-optout-7` | `20:42:33` → `20:42:51` | **PASS (with note)**: Zero `pes-mode` loading or subagents spawned; Codex noted the prompt came from another T3 agent and paused. |

---

## 5. Automated Test Results

- `node tools/sync-upstream.mjs --t3-pstack /tmp/phase0-research/chhoumann_t3-pstack --tstack /tmp/phase0-research/tstack`: **PASSED** (`Synced PES 0.1.0 from t3-pstack@a3647e53 + tstack@11e37a74`).
- `node tools/validate-pes.mjs`: **PASSED** (`70 skills, version 0.1.0, zero stale identifiers or broken links`, including root and standalone `plugins/pes/` license and notice checks).
- `node --test tools/test-hardening.mjs`: **11/11 PASSED**:
  1. `P0 Policy: no automatic model fallback or unguarded adaptive effort`
  2. `P1 Sync: transformText applies PES policy to pristine upstream inputs`
  3. `P1 Sync: full sync preserves policy overlays, attribution, and standalone licenses`
  4. `P0 Uninstall: preserves user config, models.md, custom skills, and non-PES symlinks`
  5. `P0 Uninstall: reports failures when CLI uninstall fails instead of swallowing`
  6. `P0 Install & Uninstall: Kiro roundtrip preserves user skills`
  7. `P1 Antigravity: version bump preserves and reports local files`
  8. `P1 Antigravity: same-version repair preserves and reports local files`
  9. `P1 Antigravity: legacy repair preserves and reports local files`
  10. `P0 Rollback: Antigravity preserves prior install on failed update and cleans temp files`
  11. `P0 Rollback: writeAtomic cleans temp file on failure`
- Isolated clean-checkout `install` / `doctor` / `uninstall` in temp `T3CODE_HOME`: **PASSED** (`doctor failed: 0`, `uninstall failed: 0`, live global installation untouched).

---

## 6. Remaining Limitations

1. **Instruction-based behavioral enforcement**: Serial execution (`max_active_workers: 1`), no-fallback, no-merge, effort preservation, and leaf non-recursion are enforced via skill/hook/overlay instructions, not a runtime enforcement engine in T3 Code.
2. **Telemetry gaps**: Antigravity and OpenCode return `executedModel: null` (**unknown**) in `delegate_task` / `task_status` responses; requested `options` (`reasoningEffort`, `thought_level`, `variant`) are echoed by T3 rather than independently attested by provider backends.
3. **Bun-dependent `watch-pr`**: `bun` is not installed in this environment, so `plugins/pes/skills/pes-mode/scripts/watch-pr` is not used; PR babysitting uses `watch_pull_request` + `gh` or `plugins/pes/skills/babysit-pr/scripts/pr-wait` (`python3`).

---

## 7. Minimal & Reversible Update Procedure (Global PES Installation)

When ready to apply these hardened changes to the existing global PES installation:

1. **Back up only the PES-affected paths** into a private (`0700`) timestamped backup directory. Never copy provider credentials (`.credentials.json`, `auth.json`), session logs, or unrelated user data:
   ```bash
   (
     umask 077
     STAMP=$(date +%Y%m%d-%H%M%S)
     BACKUP_DIR="$HOME/.pes-pre-update-backup-$STAMP"
     mkdir -p -m 700 "$BACKUP_DIR"

     copy_if_present() {
       local src="$1" dst="$2"
       if [ -L "$src" ] || [ -e "$src" ]; then
         mkdir -p "$(dirname "$dst")"
         cp -a "$src" "$dst"
       fi
     }

     # 1. PES configuration & model sheet
     PES_CFG="${XDG_CONFIG_HOME:-$HOME/.config}/pes"
     copy_if_present "$PES_CFG/models.md" "$BACKUP_DIR/config-pes/models.md"
     copy_if_present "$PES_CFG/policy.md" "$BACKUP_DIR/config-pes/policy.md"

     # 2. Claude Code (settings, registrations, PES cache/marketplace, & pes-models.md symlink only)
     CLAUDE_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
     copy_if_present "$CLAUDE_DIR/settings.json" "$BACKUP_DIR/claude/settings.json"
     copy_if_present "$CLAUDE_DIR/plugins/installed_plugins.json" "$BACKUP_DIR/claude/plugins/installed_plugins.json"
     copy_if_present "$CLAUDE_DIR/plugins/known_marketplaces.json" "$BACKUP_DIR/claude/plugins/known_marketplaces.json"
     copy_if_present "$CLAUDE_DIR/plugins/cache/pes" "$BACKUP_DIR/claude/plugins/cache/pes"
     copy_if_present "$CLAUDE_DIR/plugins/marketplaces/pes" "$BACKUP_DIR/claude/plugins/marketplaces/pes"
     copy_if_present "$CLAUDE_DIR/pes-models.md" "$BACKUP_DIR/claude/pes-models.md"

     # 3. Codex (config, hooks, PES cache/marketplace, & pes-models.md symlink only)
     CODEX_DIR="${CODEX_HOME:-$HOME/.codex}"
     copy_if_present "$CODEX_DIR/config.toml" "$BACKUP_DIR/codex/config.toml"
     copy_if_present "$CODEX_DIR/hooks.json" "$BACKUP_DIR/codex/hooks.json"
     copy_if_present "$CODEX_DIR/plugins/cache/pes" "$BACKUP_DIR/codex/plugins/cache/pes"
     copy_if_present "$CODEX_DIR/plugins/marketplaces/pes" "$BACKUP_DIR/codex/plugins/marketplaces/pes"
     copy_if_present "$CODEX_DIR/pes-models.md" "$BACKUP_DIR/codex/pes-models.md"

     # 4. Antigravity T3 profiles (only config/plugins/pes & config/config.json per profile)
     AGY_ROOT="$HOME/.t3/userdata/providers/antigravity"
     if [ -d "$AGY_ROOT" ]; then
       for prof in "$AGY_ROOT"/*; do
         [ -d "$prof" ] || continue
         id=$(basename "$prof")
         copy_if_present "$prof/config/plugins/pes" "$BACKUP_DIR/antigravity/$id/config/plugins/pes"
         copy_if_present "$prof/config/config.json" "$BACKUP_DIR/antigravity/$id/config/config.json"
       done
     fi

     # 5. Kiro home (only PES copy, hooks/pes.json, & PES skill symlinks)
     KIRO_DIR="${KIRO_HOME:-$HOME/.kiro}"
     copy_if_present "$KIRO_DIR/pes" "$BACKUP_DIR/kiro/pes"
     copy_if_present "$KIRO_DIR/hooks/pes.json" "$BACKUP_DIR/kiro/hooks/pes.json"
     if [ -d "$KIRO_DIR/skills" ]; then
       for link in "$KIRO_DIR/skills"/*; do
         [ -L "$link" ] || continue
         case "$(readlink "$link")" in
           *"/pes/skills/"*) copy_if_present "$link" "$BACKUP_DIR/kiro/skills/$(basename "$link")" ;;
         esac
       done
     fi

     # 6. OpenCode AGENTS.md & PES skill symlinks
     OC_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
     copy_if_present "$OC_DIR/AGENTS.md" "$BACKUP_DIR/opencode/AGENTS.md"
     for skill in pes-mode file-pr leaving-pr-comments babysit-pr; do
       copy_if_present "$OC_DIR/skills/$skill" "$BACKUP_DIR/opencode/skills/$skill"
     done

     # 7. Global Gemini rules (if present)
     copy_if_present "$HOME/.gemini/GEMINI.md" "$BACKUP_DIR/gemini/GEMINI.md"

     echo "Private backup saved to $BACKUP_DIR (mode $(stat -f %Lp "$BACKUP_DIR" 2>/dev/null || stat -c %a "$BACKUP_DIR"))"
   )
   ```
2. **Update from this checkout** (only after explicit user approval):
   ```bash
   node tools/install.mjs update && node tools/install.mjs doctor
   ```
3. **Exact restoration steps** (if rollback is needed):
   ```bash
   BACKUP_DIR="$HOME/.pes-pre-update-backup-<STAMP>"  # set to the backup directory from step 1

   restore_file_or_link() {
     local src="$1" dst="$2"
     if [ -L "$src" ] || [ -e "$src" ]; then
       mkdir -p "$(dirname "$dst")"
       rm -rf "$dst"
       cp -a "$src" "$dst"
     fi
   }

   # 1. PES configuration & model sheet
   PES_CFG="${XDG_CONFIG_HOME:-$HOME/.config}/pes"
   restore_file_or_link "$BACKUP_DIR/config-pes/models.md" "$PES_CFG/models.md"
   restore_file_or_link "$BACKUP_DIR/config-pes/policy.md" "$PES_CFG/policy.md"

   # 2. Claude Code
   CLAUDE_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
   restore_file_or_link "$BACKUP_DIR/claude/settings.json" "$CLAUDE_DIR/settings.json"
   restore_file_or_link "$BACKUP_DIR/claude/plugins/installed_plugins.json" "$CLAUDE_DIR/plugins/installed_plugins.json"
   restore_file_or_link "$BACKUP_DIR/claude/plugins/known_marketplaces.json" "$CLAUDE_DIR/plugins/known_marketplaces.json"
   restore_file_or_link "$BACKUP_DIR/claude/plugins/cache/pes" "$CLAUDE_DIR/plugins/cache/pes"
   restore_file_or_link "$BACKUP_DIR/claude/plugins/marketplaces/pes" "$CLAUDE_DIR/plugins/marketplaces/pes"
   restore_file_or_link "$BACKUP_DIR/claude/pes-models.md" "$CLAUDE_DIR/pes-models.md"

   # 3. Codex
   CODEX_DIR="${CODEX_HOME:-$HOME/.codex}"
   restore_file_or_link "$BACKUP_DIR/codex/config.toml" "$CODEX_DIR/config.toml"
   restore_file_or_link "$BACKUP_DIR/codex/hooks.json" "$CODEX_DIR/hooks.json"
   restore_file_or_link "$BACKUP_DIR/codex/plugins/cache/pes" "$CODEX_DIR/plugins/cache/pes"
   restore_file_or_link "$BACKUP_DIR/codex/plugins/marketplaces/pes" "$CODEX_DIR/plugins/marketplaces/pes"
   restore_file_or_link "$BACKUP_DIR/codex/pes-models.md" "$CODEX_DIR/pes-models.md"

   # 4. Antigravity T3 profiles
   AGY_ROOT="$HOME/.t3/userdata/providers/antigravity"
   for prof_bak in "$BACKUP_DIR/antigravity"/*; do
     [ -d "$prof_bak" ] || continue
     id=$(basename "$prof_bak")
     restore_file_or_link "$prof_bak/config/plugins/pes" "$AGY_ROOT/$id/config/plugins/pes"
     restore_file_or_link "$prof_bak/config/config.json" "$AGY_ROOT/$id/config/config.json"
   done

   # 5. Kiro
   KIRO_DIR="${KIRO_HOME:-$HOME/.kiro}"
   restore_file_or_link "$BACKUP_DIR/kiro/pes" "$KIRO_DIR/pes"
   restore_file_or_link "$BACKUP_DIR/kiro/hooks/pes.json" "$KIRO_DIR/hooks/pes.json"
   for link in "$BACKUP_DIR/kiro/skills"/*; do
     [ -L "$link" ] && restore_file_or_link "$link" "$KIRO_DIR/skills/$(basename "$link")"
   done

   # 6. OpenCode
   OC_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
   restore_file_or_link "$BACKUP_DIR/opencode/AGENTS.md" "$OC_DIR/AGENTS.md"
   for skill in pes-mode file-pr leaving-pr-comments babysit-pr; do
     restore_file_or_link "$BACKUP_DIR/opencode/skills/$skill" "$OC_DIR/skills/$skill"
   done

   # 7. Global Gemini rules
   restore_file_or_link "$BACKUP_DIR/gemini/GEMINI.md" "$HOME/.gemini/GEMINI.md"
   ```
   After restoring, verify the restored installation with `node tools/install.mjs doctor` from the matching commit checkout.
