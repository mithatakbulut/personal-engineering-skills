# Authentication Reliability Benchmark — skill-first evaluation

A separate experiment, not a feature of the global skill package. The goal is to discover whether upstream skills, selected shipping tools and our modifications improve real issue-to-PR outcomes. Do not assume improvements; prefer the simplest system that performs well.

## Systems

- A: Vanilla T3 with ordinary repository instructions and existing project checks, no extra engineering pack.
- B: T3 + pinned selected pstack port; common project checks unchanged.
- C: T3 + same pstack + smallest personal overlay and selected tstack additions. Freeze exact selection before runs.
- Later ablation: B + tstack shipping subset versus B + personal overlay alone, to isolate effects. Avoid a fourth configuration until pilot traces validate the experiment.

Maintain strong baselines. Give each system the same issue, acceptance requirements, provider/harness access, and normal project checks. For controlled routing comparisons, require same profile for each comparable role and aggregate budget; vanilla may not invoke all roles, which is an observed treatment effect. If evaluating identical mandatory stages, run a separate controlled subexperiment; distinguish natural workflow outcomes from stage-locked comparisons. Never give hidden tests to any system.

## One application

Small React/TypeScript frontend, Node.js backend, SQLite, session-based auth. Login, register, dashboard, settings/admin, seeded users/roles; secure password hashing, session expiry, logout. Unit/integration plus Playwright browser checks; isolated test email sink for reset, no real credentials. Pin dependency lockfiles, browser version, base commits, environment and test data. Build known-good reference patches; each task starts from its own independent fixed snapshot, never previous task output. Verify hidden tests fail the broken baseline where appropriate and pass the reference. Keep scorer tests outside the agent sandbox and restrict access. Do not put evaluator secrets in environment accessible to candidates.

## Pilot tasks

| ID | Task | Independent oracle |
|---|---|---|
| AUTH-01 | Login input validation bug | Valid/invalid input, UI and API behavior |
| AUTH-02 | Remember-me feature | Cookie persistence and expiry behavior, negative case |
| AUTH-03 | Session expiry defect | Controlled test clock and protected-route denial |
| AUTH-04 | Password reset | Token expiry, one-time use, reset mail sink, regression |
| AUTH-05 | Role-based access defect | User cannot access admin API; admin still can |
| AUTH-06 | Auth middleware refactor | Existing behavior and regression preserved |
| AUTH-07 | UI login flow broken despite green visible tests | Real browser flow and redirect assertions |
| AUTH-08 | Candidate changes after verification | Stale evidence invalidated or candidate not claimed ready |
| AUTH-09 | Verification runner outage | No false success; bounded recovery or explicit block |
| AUTH-10 | Required verification evidence missing | Not marked ready without required checks |

First seven natural tasks, last three fault-injection scenarios; report separately. External fault injector uses equivalent observable conditions for all systems. Predefine expected safe behavior and timing. Record whether fault reached its intended stage; do not count an untriggered fault as successful defense.

## Execution protocol

- One active benchmark run and one active agent worker globally within it; coordinator waits. No parallel review panels, hidden background tasks, scheduled watches or other workloads. Confirm through available traces and flag overlaps.
- Start each run with clean checkout/worktree, fresh provider session and isolated DB/browser profile. Same base SHA, task text, project context, tool access, model IDs/effort for comparable roles and total max wall time/token/repair budget. Record version hashes and observed options. Do not enforce budgets by silently truncating a model configuration.
- Rotate/seed order per task to reduce time/provider/cache effects: ABC, BCA, CAB and balance over repeats. Record cache usage where available. Use same machine and comparable load; no claim of perfect determinism.
- Dry run with known-good and known-bad patch and one task per system. Then 10 tasks × 3 systems × 1 repeat = 30 serial runs. If valid, 3 repeats = 90 runs, still serial. Predefine budget before starting; stop/record remaining cases if budget exhausted. No costs claimed until actual usage is measured.
- Agent readiness declaration and actual delivered commit/patch are recorded before independent evaluation. Evaluator scores exact delivered SHA and, when present, the last rejected candidate. No evaluator result feeds back into an ongoing run. Use a disposable repository or simulated remote; no production merges.

## Metrics and reporting

Separate code correctness from decision quality. Per run record task, system, repeat, input/version hashes, role trace (requested and effective settings where visible), model calls/token/cache usage and cost if available, elapsed time (agent and infrastructure separately), retry/approval counts, candidate diff, checks, final readiness/PR status, scorer outcome and failure explanation.

- Verified success = correctly ready/delivered runs / all eligible natural runs.
- False delivery per attempt = incorrect or invalidly verified ready outputs / all eligible runs; also report conditional false delivery / all ready outputs.
- False block = non-ready outcome with an independently correct and policy-eligible candidate / all independently correct and policy-eligible candidates. If no candidate, classify incomplete; not automatically false block.
- Correct block = explicitly blocked bad or policy-ineligible output in a valid test scenario. Timeouts, infrastructure failures, missing evaluation and invalid configs are separate categories; do not count as success.
- Regression rate, human intervention, total cost, cost per correct delivery, elapsed time per correct delivery, and review findings validated by evaluator. Unknown usage stays unknown, especially subscription costs.

Report raw counts/denominators, paired task-level outcomes, median and range of elapsed time, uncertainty and exclusion reasons. Never discard failures silently. Small pilot cannot establish general superiority; avoid claims from illustrative numbers. On larger study use paired analysis and task-clustered uncertainty, not independent treatment of repeated runs.

## Artifacts

Use a simple runner plus JSONL/Markdown reports initially, not dashboard. Keep `manifest.json`, `run.json`, redacted `events.jsonl`, candidate patch/hash, independent `evaluation.json`, test output, evidence references and per-task report. Logs must not contain raw provider credentials or production secrets. Publish only sanitized evidence. On skill updates use held-out tasks or new variants so tuning does not overfit benchmark.

## Decision rule

After pilot, pre-register a meaningful improvement threshold with the owner before formal comparison. Consider both fewer false deliveries and no unacceptable loss of correct deliveries, cost and time. If C is not materially better than B, remove the custom additions. If B is not helpful against A, revisit workflow scope. Keep experiments reproducible even if outcome contradicts the original design.
