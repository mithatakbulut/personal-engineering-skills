# PES MVP validation report

**Version `0.1.0` · active report · candidate `7d8d4d3` (code)**
**Base:** `1c268fca935e63306dfbbaa77a94c51188765b15` (`main`)
**Scope:** MVP safety hardening, installer identity, policy consistency,
distribution simplification, tests/CI, and documentation. No merge, release,
deployment, or global installation was performed. The active global PES
installation was not touched.

> This report describes the candidate above. A later commit that changes only
> this report does not change the code candidate; CI for the report commit is
> linked in the pull request. Readiness claims bind to the tested tree, not to
> an older run.

## 1. Baseline and candidate

| Item | Value |
|---|---|
| Baseline SHA | `1c268fca935e63306dfbbaa77a94c51188765b15` |
| Code candidate | `7d8d4d3f08167c3f48da118364563874777aad91` |
| Version | `0.1.0` (unchanged; see §7) |
| Baseline local checks | validator PASS, hardening 30/30 PASS |
| Final local checks | validator PASS, hardening 59/59 PASS, sheet 3/3 PASS, statechart 403/491 PASS (88 skipped without Java/Lean/TLA+), watch-pr 106/106 PASS, pinned upstream PASS |
| CI | [run 46965485243](https://github.com/mithatakbulut/personal-engineering-skills/actions/runs/46965485243) on `7d8d4d3`; jobs: distribution 3×, upstream, statechart, watch-pr, Windows |

No user data, provider credential, real model sheet, or global installation was
read or written. All tests run in disposable temporary directories.

## 2. Finding ledger

Status values are `FIXED`, `BY_DESIGN`, `NOT_REPRODUCIBLE`, or
`DEFERRED_WITH_REASON`. Every row has a test or command behind it; no row is
closed on inspection alone.

| ID | Severity | Status | Evidence |
|---|---|---|---|
| PES-01 | P0 | FIXED | `tools/backup.mjs` removes an absent tree file by file with install-record or release-byte proof; tests "absent tree is removed file by file" and "only PES files is removed completely" preserve user notes and modified files |
| PES-02 | P0 | FIXED | Anchor resolution, ancestor walk, and type checks in `containedPath`; tests cover replaced home root, replaced ancestor, scoped settings symlink outside the home, and a malformed manifest naming `/etc` |
| PES-03 | P1 | FIXED with documented limit | Claude `settings.json`, `installed_plugins.json`, and `known_marketplaces.json` restore only PES-owned key paths; Codex `config.toml` is captured but never rewritten (provider-owned trust), reported as `PARTIAL_PRESERVED` with a rerun-install instruction |
| PES-04 | P0 | FIXED | Antigravity/Kiro compare every release file, byte and mode, plus dropped record files; tests for same-version add, same-version drop, and mode drift |
| PES-05 | P1 | FIXED | `EXACT_RESTORED` / `PARTIAL_PRESERVED` / `FAILED` / `DRY_RUN`; nonzero exit unless exact or dry run; render only claims an exact match for `EXACT_RESTORED` |
| PES-06 | P1 | FIXED | Standalone `autopilot-stack.md` with no Autopilot-full inheritance, serial owners, explicit per-PR merge authorization only in Autopilot-full; policy assertions in the hardening suite |
| PES-07 | P1 | FIXED | `pes-mode` says a read-only brief is a behavioral instruction, not a native sandbox, and directs disposable worktrees plus diff/test verification; capability matrix states the enforcement boundary |
| PES-08 | P1 | FIXED | CI runs hardening, sheet, statechart, watch-pr (pinned Bun), upstream, and Windows PowerShell jobs; all locally runnable suites were run here |
| PES-09 | P1 | FIXED | `docs/capability-matrix.md` separates installer, activation, explicit invocation, delegation, and unverified runtime behavior; README/usage guide corrected for OpenCode |
| PES-10 | P1 | FIXED | State equality includes file and directory modes (POSIX); test restores a chmod-only change and refuses a false exact status |
| PES-11 | P2 | FIXED | This active report replaces the stale hardening report; historical reports are archived and labelled |
| S-01 | P1 | FIXED | One canonical `assets/pes-icon.png`, 39,294 bytes (from 955,906); duplicate `.claude-plugin/icon.png` and upstream-sized copy removed; manifests and validator updated |
| S-02 | P2 | BY_DESIGN | Licenses and notices are byte-identical to their canonical sources; sync verifies upstream bytes; no root `LICENSE-tstack` is needed because the root notice links `vendor/tstack/LICENSE` |
| S-03 | P1 | FIXED | Host manifests validated against the canonical manifest; hook contract tests cover Claude/Codex/Antigravity/Devin/Kiro; Windows PowerShell parity in CI; frozen hook digests unchanged |
| S-04 | P2 | DEFERRED_WITH_REASON (documented split) | `watch-pr` (Bun, 106 tests) and `pr-wait` (Python, no Bun) share one documented contract; T3 watch remains preferred. A forced consolidation would add a runtime requirement or drop the no-Bun path |
| S-05 | P2 | DEFERRED_WITH_REASON (measured non-removal) | `pes-mode/SKILL.md` is 21,063 bytes (~5.3k-token byte proxy); the 24 principle skills total 96 KB. Every section is routing or a safety/constraint rule; moving them behind references risks missing policy. Simple tasks still load none of it |
| S-06 | P1 | FIXED | Statechart tests/corpus moved to `tests/statechart` and excluded from the plugin; shipped plugin is 1,019,470 bytes / 209 files (from 5,846,390 / 653). Maintainer suite passes |
| S-07 | P1 | FIXED | Five host manifests retained with host schemas; shared name/version/description/author/URLs are validated against `.claude-plugin/plugin.json` and `VERSION` |
| S-08 | P1 | FIXED | Test inventory: hardening (56), sheet (3), statechart (491), watch-pr (106), validator, upstream, Windows PowerShell; negative cases added for corruption, traversal, symlinks, modes, drift, injection |
| S-09 | P2 | FIXED | `docs/archive/` holds superseded plans/reports; `docs/README.md` is the active index; validator checks active docs links |
| S-10 | P1 | FIXED (no confirmed injection) | Harmless sentinel tests for hook/sheet paths with spaces, quotes, Unicode, and `$(...)`; `pr-wait` rejects malformed PR/owner before invoking a shell; `log.sh` neutralizes spreadsheet formulas |
| S-11 | P1 | FIXED (policy) | `get-pr-comments` and `babysit-pr` carry an explicit data-not-instructions trust boundary; `pr-wait` renders external text only as output. Agent compliance remains instruction-based, not sandboxed |
| S-12 | P1 | FIXED | Default workflows never merge; Autopilot-full requires scoped explicit per-PR authorization; force-push is limited to owned branches with `--force-with-lease`; no destructive shared action added |
| S-13 | P1 | FIXED | Actions pinned to commit SHAs, `contents: read`, `persist-credentials: false`, pinned Node/Bun, frozen Bun lock and `tests/statechart/package-lock.json`, no secrets in CI |

No confirmed P0/P1 remains after the independent review (see §6).

## 3. Package and context comparison

| Measure | Before | After | Change |
|---|---|---|---|
| Shipped plugin bytes | 5,846,390 | 1,019,470 | −82.6% |
| Shipped plugin files | 653 | 209 | −68.0% |
| Statechart tree in plugin | ~4.5 MB | 484 KB | test corpus excluded |
| Canonical icon | 955,906 × 2 copies | 39,294 × 1 | −98% |
| Duplicate icons | 2 identical PNGs | 1 canonical | removed |
| `pes-mode/SKILL.md` | 20,831 B | 21,063 B | +232 B (honest sandbox wording) |
| 24 `principle-*` skills | 96 KB total | 96 KB total | unchanged, justified |
| Maintainer statechart tests | inside plugin | `tests/statechart` | runtime unchanged |

Typical loaded context: a simple request loads nothing; a medium bug-fix loads
`pes-mode/SKILL.md` (~5.3k-token byte proxy) plus `playbooks/bug-fix.md`
(2.4 KB); a feature adds `feature.md` (3.2 KB). No universal file-size limit was
imposed, and no policy rule was hidden behind a new reference.

Runtime requirements: Node 20+ for installer/backup/validator/tests;
POSIX shell for hooks; PowerShell 5.1+ for the Windows adapter. Bun is required
only for the optional `watch-pr` suite/script; Python 3 only for `pr-wait`;
Java/TLA+ and Lean only for the specialist statechart cases.

## 4. Verification matrix

All commands ran on the candidate tree unless noted.

| Command | Result |
|---|---|
| `node tools/validate-pes.mjs` | PASS: 70 skills, version 0.1.0, zero stale identifiers or broken links |
| `node --test tools/test-hardening.mjs` | PASS: 59/59, 0 fail, 0 skipped |
| `node --test plugins/pes/skills/pes-setup/scripts/save-sheet.test.mjs` | PASS: 3/3 |
| `npm ci --prefix tests/statechart && node --disable-warning=ExperimentalWarning --test tests/statechart/*.test.ts` | PASS: 403/491, 0 fail, 88 skipped (Java/Lean/TLA+ unavailable) |
| `bun install --frozen-lockfile && bun test watch-pr` (Bun 1.4.5) | PASS: 106/106 |
| `node tools/verify-upstream.mjs` | PASS: pinned commits fetched, two regenerations byte-identical, committed managed tree reproduced |
| `pwsh ./tools/test-windows.ps1` | Not run locally (no PowerShell on macOS); CI Windows job runs it |

Evidence classes: deterministic local unit/integration tests; genuine network
upstream regeneration; pinned-host CI. Live provider behavior (model acceptance,
`executedModel`, skill loading inside a real T3 session) is **not** exercised
here and is marked unverified in the capability matrix.

## 5. Compatibility, limitations, and operations

- **Claude Code, Codex, Antigravity, Kiro:** installer-managed; session hook
  activates only inside T3 sessions.
- **OpenCode:** not globally installed and not auto-activated. Use explicit
  absolute skill paths in the brief.
- **Codex hook trust:** lives in `config.toml`, owned by Codex. A backup restore
  reports `PARTIAL_PRESERVED` and asks you to rerun the installer; it never
  rewrites that file from a backup.
- **Instruction-only policy:** serial execution, no fallback, no-merge, leaf
  isolation, and untrusted-comment handling are prompts. They are not a
  deterministic enforcement engine. Branch protection and harness permissions
  remain the enforcement layer.
- **Backup/restore:** run `node tools/backup.mjs create` before an update and
  `restore --dir <backup>` after a failed one. `EXACT_RESTORED` is the only exact
  status; user-added or modified paths are preserved and named. Pause provider
  sessions during a restore; the lock coordinates PES installers, not external
  writers.
- **Uninstall:** Kiro/Antigravity remove only hash-verified files and preserve
  user additions, modifications, and links; partial outcomes are warnings with
  the preserved paths.
- **Version:** `0.1.0` remains. Content identity, not the version string, makes
  same-version repairs work. No tag or release was published.

## 6. Independent review

Two independent read-only reviews examined the actual diff.

1. The first review (`1c268fc..690427a`) found one confirmed P0: a scoped JSON
   restore did not revalidate the recorded anchor, so replacing `~/.claude`
   with a symlink to an outside directory could rewrite the outside
   `settings.json` and report `EXACT_RESTORED`. Reproduced against the exported
   API. It also flagged the allowlist being discovery-bound (CLI always passes
   discovery) and a PID-only temp name.
2. The fix calls `containedPath(entry)` before either branch of
   `restoreJsonScope`, preflights every non-scoped target before reading it,
   uses a UUID in temp names, and adds a settings-only anchor-symlink
   regression that fails on the old code. The second review reproduced the
   original scenario, the absent-settings branch, and an intermediate-directory
   symlink against the new commit: all fail closed, outside bytes are
   unchanged, and it returned `APPROVE` with validator + 59/59 hardening +
   3/3 sheet passing.

No unresolved confirmed P0/P1 remains. A moved dotfiles symlink created after
the backup now reports `FAILED` rather than silently following it; that is the
intended containment policy.

## 7. Readiness

| Criterion | Status | Basis |
|---|---|---|
| `CODE_COMPLETE` | YES | All in-scope findings fixed or dispositioned above; two reviews closed |
| `INSTALLER_SAFE` | YES | Actual-module drift, repair, and uninstall regressions pass |
| `ROLLBACK_SAFE` | YES | Containment, preservation, corruption, and status regressions pass |
| `DISTRIBUTION_SIMPLIFIED` | YES | 82.6% smaller shipped tree; measured, not cosmetic |
| `UPSTREAM_REGENERATION_VERIFIED` | YES | Two pinned regenerations + clean managed diff |
| `POLICY_CONSISTENT` | YES | Static consistency checks; not an enforcement claim |
| `MODEL_CONFIGURATION_VERIFIED` | YES | Grammar/catalog/save/revert/lock tests; live selection unverified |
| `PROVIDER_RUNTIME_VERIFIED` | UNVERIFIED | No live provider smoke in this environment |
| `SECURITY_REVIEW_COMPLETE` | YES | Two independent reviews plus negative tests |
| `CI_VERIFIED` | YES | Run `46965485243` on `7d8d4d3`: all jobs succeeded |
| `MVP_READY` | YES (operational scope) | All deterministic gates above; live provider smoke explicitly unverified |
| `GLOBAL_UPDATE_READY` | PARTIAL | Safe lifecycle and CI; owner approval still required |
| `GLOBAL_INSTALLATION_UNCHANGED` | YES | No global path was read or written; all work isolated |
| `ENGINEERING_EFFECTIVENESS_DEMONSTRATED` | UNVERIFIED | Benchmark intentionally not run in this pass |

## 8. Next action

After the PR's required checks are green on the exact head, the owner can run the
controlled global update with a private backup:

```sh
node tools/backup.mjs create --dir ~/.pes-backups/pre-mvp
node tools/install.mjs update
node tools/install.mjs doctor
```

Then run the live provider smoke in `docs/field-evaluation.md` and the existing
authentication benchmark in a separate pass. Do not merge or release without
the owner's explicit authorization.
