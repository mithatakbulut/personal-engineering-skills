# Workflow alignment implementation (2026-12-12)

Evidence base: Phase 1 quantitative mining (1,357 threads), Phase 2 semantic
reading (80 threads + flagships), Phase 3 consolidation against this repo.
This PR implements the consolidation backlog items B1–B14 minus upstream
items; it does not merge or deploy anything by itself.

## Implemented in this change

- `babysit-pr` + Babysit playbook: `merge-authorized` mode. Requires the
  user's explicit in-thread authorization naming specific PR(s), quoted in
  the first reply; re-checks fetch/state before merging; deploy/live-smoke
  only when named. Default PR_READY stop unchanged.
- pes-mode: review-gate waiver path (user-stated waiver recorded verbatim in
  the PR body; never auto-waived), generalization-sweep trigger, status
  derivation trigger, discuss/execute/steer mode naming, turn-end evidence
  attachment for visible-surface changes.
- arena: cross-judge waiver recording; advisory (read-only jury) variant.
- session-pickup: continuation-prompt export output.
- New `audit` playbook (quantified findings → issues).
- `tools/learn-scan.mjs`: incremental local extraction. Composite cursor
  `(updated_at, thread_id)`, oldest-first, atomic state advance only after
  the batch is written, content-hash idempotent digests, secret redaction
  before any model reads them, refuses to run without an explicit
  project-scope + provider authorization config. Extraction is local;
  inference over digests is remote (operator's own T3 sessions) and is
  labeled as such in every digest.
- `tools/learn-queue.mjs`: proposal lifecycle
  (proposed/accepted/rejected/deferred/superseded) with required evidence,
  confidence, frequency + denominator, overlap, benefit, metric,
  implementation commit, and evaluation results. Rejected duplicates are
  refused without new thread evidence.
- `automate-me` / `reflect`: learning-loop sections (cursor, queue,
  proposal-only, no auto-resume of interrupted threads).
- `tools/preflight.mjs`: report-only ambient inventory (disk, worktrees,
  gh auth, toolchain).
- `tools/scan-secrets.mjs`: deterministic secret-shape scan reporting
  pattern names only.
- `tools/janitor-weekly.sh`: report-only weekly wrapper over the existing
  worktree-audit lever.

Installed outside this repo (machine config, same day): behavioral-defaults
supplement appended to `~/.config/opencode/AGENTS.md` (original preserved at
`AGENTS.md.bak-20261212-workflow`), `~/.config/pes/learning.json` with
explicit project/provider scope, weekly report-only janitor schedule in
T3, and an upstream telemetry issue
(pingdotgg/t3code#54063: executed-model/token reporting + visible child-run
terminal status).

## Verification

- `node tools/validate-pes.mjs` — PASS (72 skills).
- `node --test tools/learn.test.mjs` — 11/11 (cursor order, idempotency,
  active-thread deferral without consumption, provider fail-closed check,
  state lock contention, queue lifecycle + duplicate guards, multiple
  evaluations without status change, secret scan incl. directory walk,
  preflight smoke).
- Pre-merge hardening (independent review round 2): merge authorization
  bound to repo#PR + head SHA (later pushes invalidate; pronoun examples
  removed); waiver scoped to PR+head; deploy step must be named verbatim
  by the user; extraction cursor separated from mined-digest ledger;
  queue transitions constrained (accepted requires commit).

## First incremental learning cycle (real run, 2026-12-12)

- Baseline cursor set to the Phase 1/2 research cutoff
  (`2026-12-12T03:23:42.571Z`, last in-scope thread then); earlier smoke
  digests discarded as already-researched.
- Provider verified fail-closed (`acpRegistry_omp` authorized; unknown
  provider exits 2) before any digest was read.
- Extraction over the post-baseline window found exactly 1 eligible
  thread; it was analyzed, marked mined, and produced **0 new proposals**
  (its patterns were already covered by this PR). Report:
  `~/.config/pes/learning-report-20261212.md`; queue:
  `~/.config/pes/proposals.jsonl` (created empty, 0600).
- Weekly schedules (canonical checkout paths, report/proposal-only):
  janitor + learning, both stopping cleanly until this PR merges.
- `node --test plugins/pes/skills/pr-visual-evidence/scripts/evidence.test.mjs` — 21/21.
- `node --test tools/test-hardening.mjs` — 81 pass, 2 fail. Both failures
  reproduce identically on clean `main` (P0 rollback single-path + Kiro);
  pre-existing, unrelated to this change.

## Baselines and intended metrics (from Phase 1/2, to re-measure)

- Babysit threads reaching merge with extra manual touches (B1 target:
  zero in merge-authorized mode).
- Reviewer-unavailable bypass threads (16 in baseline corpus; target:
  explicit waivers 100%, rate visible).
- Preflight-style questions, wrong-status corrections, "prompt versene"
  asks, disk-crisis threads (targets: 0 in next mining pass).
- Silent-death runs (120 baseline incl. subagent/import threads; target
  driven by upstream #54063, not PES).

## Intentional exceptions / untouched

- Canonical checkout `pes-mode/SKILL.md` frontmatter has an unrelated
  uncommitted edit (description rewrite); preserved untouched — this branch
  is based on committed HEAD and does not include it.
- No auto-resume/watchdog: intentionally interrupted runs stay stopped;
  scheduled work is report/proposal-only.
- No new skills: capabilities landed as skill modes, playbook steps, flags
  on existing skills, and tools scripts.
- Token/cost telemetry and open-tab attach reliability are upstream T3
  items (#54063); PES records requested-vs-observed manually until then.
