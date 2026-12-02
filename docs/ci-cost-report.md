# CI cost report

This report records the measured baseline, the optimized execution paths, and the projected savings for the change-aware pipeline in [ci.md](ci.md). Numbers marked **measured** come from the GitHub Actions API. Numbers marked **projected** apply the measured per-job durations to the deterministic selector output. The full-matrix result for the optimization PR itself is **measured** once its run completes; it is updated below.

## Method

- Source: GitHub Actions API for workflow `CI` in `mithatakbulut/personal-engineering-skills`, sampled on 2026-12-02. The sample contains 27 runs, 137 jobs, and 7,365 job-seconds.
- Two baselines are shown because the repository was mid-migration:
  - **Current main workflow**: `validate` matrix (Ubuntu Node 20, Ubuntu Node 22, macOS Node 20) plus `upstream`. This is what `main` contains today.
  - **Pending full matrix**: the same workflow plus `statechart`, `watch-pr`, and `windows`. This is the recent behavior on the `t3/pes-mvp-completion` branch and the fair comparison for suites that the older main workflow never ran.
- Runner execution time is the sum of each job's `started_at` to `completed_at`. Queue time is the first job start minus the run's `created_at`. Billable minutes use GitHub's per-job rounding: `ceil(job_seconds / 60)`.
- Cost-equivalent minutes weight the operating systems as GitHub bills private repositories: Linux 1×, Windows 2×, macOS 10×. Dollar estimates use the standard Linux rate of $0.008 per billable minute; other plans have different rates, but the relative savings hold.
- Cancelled jobs are included in the baseline because GitHub bills the time they ran. This is the main source of avoidable spend in the sample.

## Baseline: measured

### All runs in the sample

| Baseline | Runs | Jobs | Jobs/run | Billable min | Billable/run | Job execution/run | Median wall time | Cost-equivalent min/run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current main workflow | 16 | 60 | 3.8 | 103 | 6.4 | 224 s | 93 s | 39.1 |
| Pending full matrix | 11 | 77 | 7.0 | 117 | 10.6 | 343 s | 243 s | 28.8 |
| Combined | 27 | 137 | 5.1 | 220 | 8.1 | 273 s | — | 34.9 |

Run conclusions: 11 success, 13 cancelled, 2 failure, 1 in progress. Nearly half of the runs were cancelled by successive pushes, yet the cancelled jobs still consumed billable minutes.

### Successful runs only

| Baseline | Runs | Jobs/run | Billable min/run | Linux | Windows | macOS | Job execution/run | Cost-equivalent min/run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current main workflow | 6 | 4.0 | 3.8 | 3.0 | 0 | 0.8 | 57 s | 11.0 |
| Pending full matrix | 6 | 7.0 | 10.0 | 8.0 | 1.0 | 1.0 | 299 s | 20.0 |

### Where the money went

- **macOS dominates.** In the current main workflow, macOS produced 58 of 103 billable minutes (56%) while doing the same distribution and hardening checks as Ubuntu. At the 10× multiplier, macOS was 580 of 625 cost-equivalent minutes (93%).
- **Cancelled macOS jobs are expensive.** One cancelled macOS validation job ran for 901 s (15 billable minutes) before the next push cancelled the run. At the 10× multiplier that single cancelled job cost 150 Linux-equivalent minutes.
- **Queue time is not the problem.** Median queue time was 2 s (main) and 3 s (full matrix). The cost is runner execution, not waiting.
- **The pending full matrix repeats expensive work.** It ran statechart (~181 s), watch-PR (~10 s), and Windows (~28 s) on every PR, including documentation and PES-owned skill changes that cannot affect them.

## Statechart investigation

The statechart suite was the most expensive targeted job: ~181 s per run, 41 billable minutes across the 11 pending-matrix runs. It is not an install or setup problem. The pinned dev dependency installs in ~1 s. Local runs measured 83 s at `--test-concurrency=1`, 89 s at `2`, and 86 s at `6`; the difference is within noise, and the suite is dominated by subprocess/CLI integration tests inside a few long files. We did not split the suite, lower its concurrency, or remove assertions. The safe optimization is frequency: run it only for statechart changes and never on macOS or Windows. Splitting it across runners would add billing rounding and duplicate setup without reducing the total test work.

## Optimized execution paths

The selector is deterministic and covered by `tools/ci/changes.test.mjs`. The following table is a **projection** that combines its output with the measured per-job durations above. Short jobs round to one billable minute. `Statechart` is projected at four billable minutes from its measured ~181 s duration.

| Representative change | Selected jobs | Billable min | Cost-equivalent min | Projected critical path | Savings vs full-matrix 20.0 | Savings vs main 11.0 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Draft PR push (verification deferred) | gate only | 1 | 1 | ~20 s | 95% | 91% |
| Documentation only (`docs/ci.md`) | changes, core (Node 20), gate | 3 | 3 | ~55 s | 85% | 73% |
| Skill or prompt (`plugins/pes/skills/pes-mode/SKILL.md`) | changes, core (Node 20), upstream, gate | 4 | 4 | ~55 s | 80% | 64% |
| PES-owned code (`pr-visual-evidence/.../evidence.mjs`) | changes, core (Node 20 + 22), gate | 4 | 4 | ~55 s | 80% | 64% |
| Statechart (`statechart/scripts/pipeline.ts`) | changes, core (20 + 22), upstream, statechart, gate | 9 | 9 | ~206 s | 55% | 18% |
| watch-PR (`watch-pr/policy.ts`) | changes, core (20 + 22), upstream, watch-PR, gate | 6 | 6 | ~55 s | 70% | 45% |
| Installer / both platforms (`tools/install/homes.mjs`) | changes, core (20 + 22), upstream, macOS, Windows, gate | 7 | 17 | ~55 s | 15% | −55% |
| Windows-only hook (`session-start.ps1`) | changes, core (Node 20), upstream, Windows, gate | 5 | 6 | ~55 s | 70% | 45% |
| macOS-only hook (`session-start.sh`) | changes, core (Node 20), upstream, macOS, gate | 5 | 14 | ~55 s | 30% | −27% |
| Full CI (workflow, version, pin, or unknown change) | changes, core (20 + 22), upstream, statechart, watch-PR, macOS, Windows, gate | 12 | 22 | ~206 s | −10% | −100% |

Reading the table:

- The 50–70% target is supported for the common paths: documentation, skills/prompts, PES-owned code, statechart, watch-PR, and Windows-only changes. Documentation and PES-owned changes exceed it.
- Statechart changes save 55% against the full matrix: the suite still runs, but macOS, Windows, and watch-PR do not.
- Installer and macOS-hook paths are below target because they genuinely need the 10× macOS runner and the 2× Windows runner. They still avoid statechart, watch-PR, and the other platform they do not need. The comparison against the older main workflow is negative because that workflow never ran the Windows suite and did not run statechart or watch-PR at all; the new pipeline is not weakening coverage to win the comparison.
- Full CI is deliberately not optimized. It adds the change-detection and gate jobs (~2 billable minutes) to make the merge gate trustworthy. It is the release-gate path, not the common path.
- Dollar estimates at $0.008/Linux-equivalent minute: documentation $0.024, skill $0.032, PES-owned code $0.032, statechart $0.072, watch-PR $0.048, installer $0.136, Windows-only $0.048, macOS-only $0.112, full $0.176. The measured successful-run baselines are $0.088/run (main) and $0.160/run (full matrix).

### Workflow executions and jobs per run

One workflow run per PR event and per `main` push is intentional: every revision needs a status for the current head. The saving is what runs inside the run, not pretending a new revision is already verified.

| Event | Job instances | Notes |
| --- | ---: | --- |
| Draft PR push | 1 | Gate only; fails explicitly until ready for review |
| Documentation PR | 3 | Changes, core Node 20, gate |
| Skill/prompt PR | 4 | Adds upstream regeneration |
| PES-owned code PR | 4 | Core Node 20 + 22; no upstream |
| Statechart PR | 6 | Adds statechart; no macOS or Windows |
| Installer PR | 7 | Adds macOS and Windows |
| Full CI | 9 | Includes both Node versions and every suite |

The baseline pending matrix used 7 job instances on every PR. The new pipeline uses 1–7 for targeted paths and 9 for full CI. The two extra job instances in full CI are change detection and the gate.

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
| Job instances | _pending_ |
| Billable minutes (Linux / Windows / macOS) | _pending_ |
| Cost-equivalent minutes | _pending_ |
| Wall time (created → completed) | _pending_ |
| Queue time | _pending_ |
| `CI required` result | _pending_ |

## Observed versus projected

- **Observed:** all baseline figures in this report; the full-matrix result for this PR (above) once the run completes.
- **Projected:** every targeted path in the optimized table. The selection is the real selector output; the durations come from the measured baseline jobs. A targeted path has not been measured end-to-end in this PR because any commit on this branch selects full CI.
- **Not claimed:** a single blended savings percentage across an unknown future PR mix. The per-path table is the defensible claim. Under a mix weighted toward documentation, skills, and PES-owned code, the projected savings against the pending full matrix are in the 55–85% range; an installer-heavy mix is lower.

## Limitations

- Branch protection and rulesets are unavailable on this private repository's current plan. The `CI required` gate is implemented and tested, but it cannot be configured as a required check until the repository is public or on a plan with protection. This is recorded in [ci.md](ci.md).
- GitHub's billing multipliers and per-minute rates vary by plan. The report uses the standard private-repository rates; the raw billable minutes and OS split are the durable measurements.
- The sample is one day of activity (27 runs). It is large enough to identify the macOS and cancellation drivers, but not a long-term average. Re-run the same API query after a week of the new workflow to replace projections with observed targeted-path numbers.
