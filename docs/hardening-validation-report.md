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

- `node tools/validate-pes.mjs`: **PASSED** (`70 skills, version 0.1.0, zero stale identifiers or broken links`).
- `node --test tools/test-hardening.mjs`: **6/6 PASSED**:
  1. `P0 Policy: no automatic model fallback or unguarded adaptive effort`
  2. `P0 Uninstall: preserves user config, models.md, custom skills, and non-PES symlinks`
  3. `P0 Uninstall: reports failures when CLI uninstall fails instead of swallowing`
  4. `P0 Install & Uninstall: Kiro roundtrip preserves user skills`
  5. `P0 Rollback: Antigravity preserves prior install on failed update and cleans temp files`
  6. `P0 Rollback: writeAtomic cleans temp file on failure`
- Isolated clean-checkout `install` / `doctor` / `uninstall` in temp `T3CODE_HOME`: **PASSED** (`doctor failed: 0`, `uninstall failed: 0`, live global installation untouched).

---

## 6. Remaining Limitations

1. **Instruction-based behavioral enforcement**: Serial execution (`max_active_workers: 1`), no-fallback, no-merge, effort preservation, and leaf non-recursion are enforced via skill/hook/overlay instructions, not a runtime enforcement engine in T3 Code.
2. **Telemetry gaps**: Antigravity and OpenCode return `executedModel: null` (**unknown**) in `delegate_task` / `task_status` responses; requested `options` (`reasoningEffort`, `thought_level`, `variant`) are echoed by T3 rather than independently attested by provider backends.
3. **Bun-dependent `watch-pr`**: `bun` is not installed in this environment, so `plugins/pes/skills/pes-mode/scripts/watch-pr` is not used; PR babysitting uses `watch_pull_request` + `gh` or `plugins/pes/skills/babysit-pr/scripts/pr-wait` (`python3`).

---

## 7. Minimal & Reversible Update Procedure (Global PES Installation)

When ready to apply these hardened changes to the existing global PES installation:

1. **Back up every affected provider installation, registration, hook, symlink, and configuration** into a timestamped backup directory:
   ```bash
   STAMP=$(date +%Y%m%d-%H%M%S)
   BACKUP_DIR="$HOME/.pes-pre-update-backup-$STAMP"
   mkdir -p "$BACKUP_DIR"

   # 1. PES configuration & model sheet
   [ -d "$HOME/.config/pes" ] && cp -a "$HOME/.config/pes" "$BACKUP_DIR/config-pes"

   # 2. Claude Code registrations, plugins, & pes-models.md symlink
   [ -d "$HOME/.claude" ] && cp -a "$HOME/.claude" "$BACKUP_DIR/claude"

   # 3. Codex registrations, plugins, hooks trust, & pes-models.md symlink
   [ -d "$HOME/.codex" ] && cp -a "$HOME/.codex" "$BACKUP_DIR/codex"

   # 4. Antigravity T3 profiles (plugins & config)
   if [ -d "$HOME/.t3/userdata/providers/antigravity" ]; then
     mkdir -p "$BACKUP_DIR/antigravity"
     cp -a "$HOME/.t3/userdata/providers/antigravity" "$BACKUP_DIR/antigravity/"
   fi

   # 5. Kiro home (if present)
   [ -d "$HOME/.kiro" ] && cp -a "$HOME/.kiro" "$BACKUP_DIR/kiro"

   # 6. OpenCode AGENTS.md & skill symlinks
   [ -d "$HOME/.config/opencode" ] && cp -a "$HOME/.config/opencode" "$BACKUP_DIR/opencode"

   # 7. Global Gemini rules (if present)
   [ -f "$HOME/.gemini/GEMINI.md" ] && cp -a "$HOME/.gemini/GEMINI.md" "$BACKUP_DIR/GEMINI.md"

   echo "Backup saved to $BACKUP_DIR"
   ```
2. **Update from this checkout** (only after explicit user approval):
   ```bash
   node tools/install.mjs update && node tools/install.mjs doctor
   ```
3. **Rollback if needed**:
   - Restore the backed-up directories/files from `$BACKUP_DIR` (or re-run `node tools/install.mjs install --source <previous-commit-checkout>`).

---

## 8. Open-Source Attribution, Licensing, & Provenance Audit

### Findings

1. **Corrupted attribution in namespace transform (`tools/sync-upstream.mjs`)**: Blind global replacements (`pstack` -> `pes`, `t3-pstack` -> `pes`, `poteto-mode` -> `pes-mode`, `Christian Bager Bach Houmann` -> `PES Maintainers (derived from Christian Bager Bach Houmann's pes)`) rewrote upstream project names and URLs inside attribution statements, licenses, manifests, and skill guide links.
2. **Misleading manifest & README phrasing**: `.claude-plugin/marketplace.json`, `plugins/pes/.claude-plugin/plugin.json`, `plugins/pes/.codex-plugin/plugin.json`, `plugins/pes/.antigravity-plugin/plugin.json`, and `plugins/pes/README.md` contained phrases such as `"Lauren Tan's pes"`, `"Original pes by Lauren Tan"`, and `"PES Maintainers (derived from Christian Bager Bach Houmann's pes)"`.
3. **Broken upstream & notice links**:
   - `plugins/pes/README.md` linked to `https://github.com/cursor/plugins/tree/main/pes` and nonexistent `SECURITY.md` / `NOTICE.md` files.
   - `plugins/pes/skills/pes-help/SKILL.md` linked to `https://github.com/cursor/plugins/blob/main/pes/docs/guide/...` and `02-pes-mode.md`.
   - `plugins/pes/skills/pes-mode/references/licenses/NOTICE.md` linked to `cursor/plugins/.../pes`, `michael-denyer/pes-claude`, and nonexistent `NOTICE.md` / `CHANGES.md` files.
4. **Missing `tstack` MIT license in standalone plugin**: `plugins/pes/` and `plugins/pes/skills/pes-mode/references/licenses/` omitted `LICENSE-tstack` (`vendor/tstack/LICENSE`), and `plugins/pes/THIRD_PARTY_NOTICES.md` linked to `vendor/tstack/LICENSE` outside the standalone plugin directory.
5. **Corrupted packaged license & asset provenance**:
   - `plugins/pes/skills/pes-mode/references/licenses/LICENSE` had `Copyright (c) 2026 Christian Bager Bach Houmann` overwritten.
   - `plugins/pes/.codex-plugin/plugin.json` and `plugins/pes/.antigravity-plugin/plugin.json` referenced nonexistent `assets/pes-icon.png` instead of the inherited `assets/pstack-icon.png`, and `plugins/pes/assets/pstack-icon.prompt.txt` rewrote `pstack-claude` to `pes-claude`.
   - `plugins/pes/skills/pes-mode/scripts/watch-pr/verdicts.test.ts` rewrote `pstack-claude` / `t3-pstack` in its attribution header.

### Fixes Applied

- **Root `README.md` & `plugins/pes/README.md`**: Explicitly describe PES as a derivative distribution maintained by `PES Maintainers`, built on Lauren Tan's `pstack`, Cursor's `cursor-team-kit` and `thermos`, Christian Bager Bach Houmann's `t3-pstack` (incorporating Michael Denyer's `pstack-claude` and Sergey Chilingaryan's `jutsu`), and selected skills from `t3dotgg/tstack`. Clearly distinguish upstream capabilities from PES-specific contributions (`config/policy.md`, serial/no-merge/no-fallback overlays, `tstack` bundle, `sync-upstream.mjs`, `validate-pes.mjs`, `uninstall`/rollback hardening).
- **Manifests (`.claude-plugin/marketplace.json`, `plugins/pes/.{claude,codex,antigravity}-plugin/plugin.json`)**: Identify `PES Maintainers` as distribution maintainers, use accurate derivative descriptions, and point `composerIcon`/`logo` to `assets/pstack-icon.png`.
- **Licenses & Notices (`THIRD_PARTY_NOTICES.md`, `plugins/pes/THIRD_PARTY_NOTICES.md`, `plugins/pes/LICENSE-tstack`, `plugins/pes/skills/pes-mode/references/licenses/*`)**:
  - Verified `LICENSE`, `LICENSE-cursor-team-kit`, `LICENSE-thermos`, and `vendor/tstack/LICENSE` byte-for-byte against pinned upstream checkouts (`chhoumann/t3-pstack@a3647e53ad32e4139d4a26ecaba31624118889af` and `t3dotgg/tstack@11e37a74d0a6868c121cd0910ab2b3bd9873b92a`).
  - Added `LICENSE-tstack` to `plugins/pes/` and `plugins/pes/skills/pes-mode/references/licenses/`, restored `references/licenses/LICENSE`, preserved upstream `NOTICE.md` / `NOTICE-skills.md` details (including `pstack-claude` PRs `#95`, `#97`, `#153`, `#271`, `#277` and `sergchil/jutsu`), and explicitly attributed inherited icon assets (`icon.png`, `pstack-icon.png`, `pstack-icon.prompt.txt`).
- **Upstream URLs & Headers (`pes-help/SKILL.md`, `verdicts.test.ts`, `pstack-icon.prompt.txt`)**: Restored original upstream URLs and attribution comments.
- **Sync & Automated Validation (`tools/sync-upstream.mjs`, `tools/validate-pes.mjs`, `tools/test-hardening.mjs`)**:
  - Updated `tools/sync-upstream.mjs` to protect upstream URLs, attribution headers, and license files during sync, and to copy `LICENSE-tstack` and clean manifests/notices deterministically.
  - Extended `tools/validate-pes.mjs` to verify license byte parity, required provenance entries, absence of corrupted attribution/URLs, manifest asset/agent/hook paths, and local markdown links.
  - Added regression tests in `tools/test-hardening.mjs` covering `sync-upstream.mjs` attribution preservation and `validate-pes.mjs` failure detection.

### Audit Verification

- `node tools/validate-pes.mjs`: **PASSED** (`PES validation PASSED: 70 skills, version 0.1.0, zero stale identifiers or broken links.`).
- `node --test tools/test-hardening.mjs`: **10/10 PASSED** (`0` failed, `0` skipped).
- Clean upstream sync re-run against pinned `t3-pstack` (`a3647e5`) and `tstack` (`11e37a7`) checkouts reproduced the corrected release files deterministically.
- Global PES installation remained untouched.
