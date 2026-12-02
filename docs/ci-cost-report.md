# CI cost report

This report records the measured baseline, the optimized execution paths, and the projected savings for the change-aware pipeline in [ci.md](ci.md). Numbers marked **measured** come from the GitHub Actions API. Numbers marked **projected** apply measured per-job durations to the deterministic selector output. The full-matrix result for the optimization PR itself is **measured** once its run completes; it is updated below.

## Method

- Source: GitHub Actions API for workflow `CI` in `mithatakbulut/personal-engineering-skills`, sampled on 2026-12-02. The sample contains 27 runs, 124 executed jobs, and 3,832 job-seconds after removing queue-only jobs.
- **Executed job:** GitHub assigned a runner (`runner_id > 0` or a non-empty runner name) or the job executed at least one step. Only executed jobs count toward job totals, runner execution, and cost.
- **Queue-only job:** `runner_id=0`, empty runner name, and no executed steps. It waited in the runner queue and never ran. It is excluded from job totals and cost, and reported separately as waiting time.
- Runner execution time is the sum of each executed job's `started_at` to `completed_at`. Queue time is the run's `created_at` to the first executed job's `started_at`. Observed latency is `created_at` to `updated_at`; it includes queue waits, queue-only jobs, and re-run gaps, so it is not a cost measure.
- Billable minutes use GitHub's per-job rounding: `ceil(executed_job_seconds / 60)`.
- Cost-equivalent minutes weight the operating systems as GitHub bills private repositories: Linux 1×, Windows 2×, macOS 10×. Dollar estimates use the standard Linux rate of $0.008 per billable minute; other plans have different rates, but the relative savings hold.
- Two baselines are shown because the repository was mid-migration:
  - **Current main workflow:** `validate` matrix (Ubuntu Node 20, Ubuntu Node 22, macOS Node 20) plus `upstream`.
  - **Pending full matrix:** the same workflow plus `statechart`, `watch-pr`, and `windows`. This is the recent behavior on the full-suite branch and the fair comparison for suites that the older main workflow never ran.

## Baseline: measured

### All runs in the sample (executed jobs only)

| Baseline | Runs | Executed jobs | Jobs/run | Billable min | Billable/run | Runner execution/run | Median observed latency | Cost-equivalent min/run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current main workflow | 16 | 50 | 3.1 | 50 | 3.1 | 45 s | 98 s | 5.9 |
| Pending full matrix | 11 | 74 | 6.7 | 104 | 9.5 | 283 s | 246 s | 17.0 |
| Combined | 27 | 124 | 4.6 | 154 | 5.7 | 142 s | — | 10.4 |

13 queue-only macOS jobs were excluded from these totals. Run conclusions: 11 success, 13 cancelled, 2 failure, 1 in progress.

### Successful runs only (executed jobs only)

| Baseline | Runs | Executed jobs | Jobs/run | Billable min | Billable/run | Linux | Windows | macOS | Runner execution/run | Median observed latency | Cost-equivalent min/run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current main workflow | 6 | 23 | 3.8 | 23 | 3.8 | 18 | 0 | 5 | 57 s | 27 s | 11.3 |
| Pending full matrix | 6 | 42 | 7.0 | 60 | 10.0 | 48 | 6 | 6 | 299 s | 322 s | 20.0 |

Successful runs are the like-for-like comparison for projected per-path savings: a merged PR is a successful run, not a cancelled one.

### Queue-only jobs and run 46951083203

Thirteen macOS validation jobs in the sample were never assigned a runner. They had `runner_id=0`, an empty runner name, and zero executed steps. Their queue waits ranged from 34 s to 901 s and were not billable. Excluding them changes the current-main all-run cost from the earlier inflated figure to 5.9 cost-equivalent minutes per run.

The requested case, **run 46951083203, job 143712215341**, is one of them:

| Field | Value |
| --- | --- |
| Job | `Distribution and installer safety (macos-latest, node 20)` |
| `runner_id` / runner name | `0` / empty |
| Executed steps | 0 |
| `started_at` → `completed_at` | 19:22:33 → 19:37:34 (901 s) |
| Billable minutes | 0 |
| Run observed latency | 903 s (19:22:32 → 19:37:35) |
| Executed jobs in that run | 3 Linux/upstream jobs, finished by 19:22:50 (~18 s) |

The 901 s was macOS queue waiting, not runner execution. The earlier report's claim that this job cost 150 Linux-equivalent minutes was wrong. It cost nothing; it delayed the run's observed completion. That distinction is why the report now separates execution from waiting.

### Where the money goes

- **Successful full matrix runs dominate.** Six successful pending-matrix runs used 60 billable minutes: Ubuntu 48, Windows 6, macOS 6. At the 10× macOS multiplier, those 6 macOS minutes are 60 of the 120 cost-equivalent minutes (50%).
- **Successful main runs are cheaper but smaller.** Six successful main runs used 23 billable minutes: Ubuntu 18, macOS 5. The macOS 5 minutes are 50 of the 68 cost-equivalent minutes (74%).
- **Queue waits are latency, not cost.** Median first-execution queue time was 3 s for main and 3 s for the full matrix. The long 901 s example is a queue-only job, not runner execution.
- **The pending full matrix repeats expensive work.** It ran statechart (~181 s), watch-PR (~10 s), and Windows (~28 s) on every PR, including documentation and PES-owned skill changes that cannot affect them.

## Statechart investigation

The statechart suite was the most expensive targeted job: ~181 s per run, 41 billable minutes across the 11 pending-matrix runs. It is not an install or setup problem. The pinned dev dependency installs in ~1 s. Local runs measured 83 s at `--test-concurrency=1`, 89 s at `2`, and 86 s at `6`; the difference is within noise, and the suite is dominated by subprocess/CLI integration tests inside a few long files. We did not split the suite, lower its concurrency, or remove assertions. The safe optimization is frequency: run it only for statechart changes and never on macOS or Windows. Splitting it across runners would add billing rounding and duplicate setup without reducing the total test work.

## Optimized execution paths

The selector is deterministic and covered by `tools/ci/changes.test.mjs`. The following table is a **projection** that combines its output with the measured per-job durations above. Short jobs round to one billable minute. `Statechart` is projected at four billable minutes from its measured ~181 s duration.

| Representative change | Selected jobs | Billable min | Cost-equivalent min | Projected critical path | Savings vs full-matrix 20.0 | Savings vs main 11.3 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Draft PR push (verification deferred) | gate only | 1 | 1 | ~20 s | 95% | 91% |
| Documentation only (`docs/ci.md`) | changes, core (Node 20), gate | 3 | 3 | ~55 s | 85% | 74% |
| Skill or prompt (`plugins/pes/skills/pes-mode/SKILL.md`) | changes, core (Node 20), upstream, gate | 4 | 4 | ~55 s | 80% | 65% |
| PES-owned code (`pr-visual-evidence/.../evidence.mjs`) | changes, core (Node 20 + 22), gate | 4 | 4 | ~55 s | 80% | 65% |
| Statechart tests (`tests/statechart/chart.test.ts`) | changes, core (20 + 22), statechart, gate | 8 | 8 | ~206 s | 60% | 29% |
| watch-PR (`watch-pr/policy.ts`) | changes, core (20 + 22), upstream, watch-PR, gate | 6 | 6 | ~55 s | 70% | 47% |
| Installer / both platforms (`tools/install/homes.mjs`) | changes, core (20 + 22), upstream, macOS, Windows, gate | 7 | 17 | ~55 s | 15% | −50% |
| Windows-only hook (`session-start.ps1`) | changes, core (Node 20), upstream, Windows, gate | 5 | 6 | ~55 s | 70% | 47% |
| macOS-only hook (`session-start.sh`) | changes, core (Node 20), upstream, macOS, gate | 5 | 14 | ~55 s | 30% | −24% |
| Full CI (workflow, version, pin, or unknown change) | changes, core (20 + 22), upstream, statechart, watch-PR, macOS, Windows, gate | 12 | 22 | ~206 s | −10% | −94% |

Reading the table:

- Against the pending full matrix, the 50–70% target is supported for documentation (85%), skills/prompts (80%), PES-owned code (80%), statechart (60%), watch-PR (70%), and Windows-only changes (70%).
- Against the older main workflow, documentation saves 74% and skills/PES-owned code save 65%. Statechart, watch-PR, installer, macOS, and full paths are not comparable: main never ran statechart, watch-PR, or Windows at all. Those rows add coverage rather than weaken it.
- Installer and macOS-hook paths remain expensive because they genuinely need the 10× macOS runner and the 2× Windows runner. They still avoid statechart, watch-PR, and the other platform they do not need.
- Full CI is deliberately not optimized. It adds change detection and the gate (~2 billable minutes) to make the merge gate trustworthy. It is the release-gate path, not the common path.
- Dollar estimates at $0.008/Linux-equivalent minute: documentation $0.024, skill $0.032, PES-owned code $0.032, statechart tests $0.064 (runtime $0.072), watch-PR $0.048, installer $0.136, Windows-only $0.048, macOS-only $0.112, full $0.176. The measured successful-run baselines are $0.090/run (main) and $0.160/run (full matrix).

### Workflow executions and jobs per run

One workflow run per PR event and per `main` push is intentional: every revision needs a status for the current head. The saving is what runs inside the run, not pretending a new revision is already verified.

| Event | Job instances | Notes |
| --- | ---: | --- |
| Draft PR push | 1 | Gate only; fails explicitly until ready for review |
| Documentation PR | 3 | Changes, core Node 20, gate |
| Skill/prompt PR | 4 | Adds upstream regeneration |
| PES-owned code PR | 4 | Core Node 20 + 22; no upstream |
| Statechart PR | 5–6 | Adds statechart; runtime changes also add upstream; no macOS or Windows |
| Installer PR | 7 | Adds macOS and Windows |
| Full CI | 9 | Includes both Node versions and every suite |

The baseline pending matrix used 7.0 job instances per successful run. The new pipeline uses 1–7 for targeted paths and 9 for full CI. The two extra job instances in full CI are change detection and the gate.

## Coverage

No suite was removed:

| Coverage | Before | After |
| --- | --- | --- |
| Distribution, licences, attribution, links | Validate matrix ×3 | Core on Node 20 (Node 22 for code changes), macOS and Windows when relevant, plus full CI |
| Hardening, backup, installers, hooks | Validate matrix ×3 | Core on Node 20 (Node 22 for code changes), macOS when installer/POSIX hook paths change, Windows hook suite when Windows paths change |
| Save-sheet tests | Pending full matrix only | Core on every PR; macOS for sheet changes |
| PR visual evidence tests | Main and pending matrix | Core on every PR (Node 22 for code changes) |
| Pinned upstream regeneration | Every PR | Managed distribution, pin, fixture, and upstream-tool changes; full CI |
| Statechart suite | Pending full matrix only | Statechart changes; full CI |
| watch-PR Bun suite | Pending full matrix only | watch-PR changes; full CI |
| Windows PowerShell and hook parity | Pending full matrix only | Windows-relevant changes; full CI |
| macOS compatibility | Every PR | Installer, backup, POSIX hook, and sheet changes; full CI |
| Change-selection and merge-gate logic | None | Core on every PR (Node 22 for code changes), plus `tools/ci/*.test.mjs` |

The macOS job runs distribution validation, the save-sheet tests, and the hardening suite, but not the PR-visual-evidence tests. Those tests are platform-independent and still run on Linux on both Node versions; removing them from macOS removes redundant cross-platform execution rather than coverage.

## This optimization PR: measured full-matrix run

> Filled from the PR's own `CI` run after it completes. This is the only path that can be measured on this PR because the PR changes `.github/**` and `tools/ci/**`, which correctly selects full CI.

| Metric | Value |
| --- | --- |
| Workflow run | _pending_ |
| Executed job instances | _pending_ |
| Billable minutes (Linux / Windows / macOS) | _pending_ |
| Cost-equivalent minutes | _pending_ |
| Runner execution (sum of job durations) | _pending_ |
| Observed latency (created → completed) | _pending_ |
| Queue time (created → first executed job) | _pending_ |
| `CI required` result | _pending_ |

## Observed versus projected

- **Observed:** all baseline figures in this report; the full-matrix result for this PR (above) once the run completes.
- **Projected:** every targeted path in the optimized table. The selection is the real selector output; the durations come from the measured baseline jobs. A targeted path has not been measured end-to-end in this PR because any commit on this branch selects full CI.
- **Not claimed:** a single blended savings percentage across an unknown future PR mix. The per-path table is the defensible claim. Against the pending full matrix, common paths project 60–85% savings; installer and macOS paths are lower, and full CI is intentionally not optimized.

## Limitations

- Branch protection and rulesets are unavailable on this private repository's current plan. The `CI required` gate is implemented and tested, but it cannot be configured as a required check until the repository is public or on a plan with protection. This is recorded in [ci.md](ci.md).
- GitHub's billing multipliers and per-minute rates vary by plan. The report uses the standard private-repository rates; the raw executed-job minutes and OS split are the durable measurements.
- The sample is one day of activity (27 runs). It is large enough to identify the macOS and repeated-matrix drivers, but not a long-term average. Re-run the same API query after a week of the new workflow to replace projections with observed targeted-path numbers.
- Observed latency includes queue-only waits and a re-run gap in one sampled run. Cost uses executed job durations only, so those waits do not affect the cost tables.
