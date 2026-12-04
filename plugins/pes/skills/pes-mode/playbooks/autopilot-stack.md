### Autopilot-stack

Deliver a stack of pull requests to verified `PR_READY`, one active worker at a
time, without merging. This playbook is standalone. It does not inherit the
`Autopilot-full` merge step, its parallel owners, or its owner-of-owners
hierarchy, so a scheduled tick or a fresh session cannot pick either up.

**No merge.** No step here merges a PR, enables auto-merge, enters a merge
queue, or pushes to the default branch. Only a narrowly scoped, explicit,
per-PR merge instruction from the operator authorizes a merge, and that work
belongs to `playbooks/autopilot-full.md` with the operator's authorization in
the same turn. Permission to implement, review, or deliver is not merge
authorization.

1. **Check plan gates and baseline before writing production code.** Scan the plan for `PR0`/spike prerequisites and open decisions. Never silently skip `PR0` to jump into production PRs: run any runnable spike first, or escalate missing operator decisions before starting the blocked PR. If the base branch already fails a required verification gate (e.g., an unrelated or date-expired fixture), prove it reproduces on the clean base without weakening any gate, and either propose a separate baseline-fix PR or ask once for explicit authorization to repair it.
2. **Advance unblocked PRs (`partial-stack progress`); escalate with options.** When a gate, missing credential, or open decision blocks only a later PR (e.g., `PR3`), keep driving every unblocked earlier or parallel PR (`PR1`, `PR2`) to `PR_READY`, and stop only at the blocked PR. Whenever you stop on a blocker, report `blocker -> affected PRs -> concrete options + recommended path` instead of an open-ended halt.
3. **Write the acceptance contract for each PR first.** Name the repository,
   base branch and SHA, the acceptance predicate, the exact verification
   command and surface, and whether an independent reviewer is required. A PR
   with no checkable predicate is not ready to start.
4. **Keep one active worker (`max_active_workers: 1`).** Dispatch one
   `delegate_task` owner per PR, sequentially. Wait for its terminal state and
   confirm via `task_status` that no pending child runs remain before
   dispatching the next owner. Each owner works in its own worktree or branch
   from the PR's base, opens the PR per `playbooks/opening-a-pr.md`, and is a
   leaf unless its brief explicitly names the subagents it may start. Never
   give an owner a second live owner above it.
5. **Open for review early; do not call it ready early.** A PR may be opened as
   soon as there is a coherent, verifiable change so CI and reviewers can run.
   Opening a PR is not `PR_READY`. A green CI run alone is not `PR_READY`
   either: the acceptance predicate, the head SHA, the verification evidence,
   and any required independent review must all agree on that head.
6. **Verify the candidate, then bind the evidence.** Re-run the documented
   command on the committed head. If the head changes after verification,
   invalidate the affected evidence and rerun it. Record the candidate SHA, the
   command, the exit status, and any skipped check with its reason. Do not
   promote a verdict from an older SHA.
7. **Stop at `PR_READY` and hand back.** Report each PR with its head SHA,
   acceptance evidence, review state, and the exact remaining operator action.
   Call `unwatch_pull_request` and stop any watcher on every terminal path:
   `PR_READY`, blocked, canceled, or closed. Never leave a watcher polling a
   finished PR.
8. **Stack only when one PR genuinely builds on another.** Base the upper PR
   on the lower PR's branch instead of trunk, as `playbooks/opening-a-pr.md`
   describes. A new head on the lower PR restacks the upper PRs; a PR whose
   `git patch-id` the restack leaves unchanged keeps its verdict, but a new
   head still needs its own green checks and its own evidence.
9. **Recover without overlap.** Cancel an interrupted or stuck owner with
   `task_cancel`, read `task_status` until it is terminal with no pending child
   runs, then dispatch a fresh owner with the original brief and the prior
   report. Never dispatch a replacement beside a run that may still write.
   **Bounded escalation.** With `# adaptive routing: on` and a validated
   `escalation target:` in the model sheet, one escalation per PR may follow the
   pes-mode Subagents rules when the work shows evidenced complexity or repeated
   attempts fail on the same verified root cause. A new review finding, a flaky
   test, broken infrastructure, an unclear acceptance contract, or an
   unavailable provider is not a trigger. The fresh owner gets the bounded
   handoff and the decision goes in the dispatch ledger with its trigger,
   rationale, requested and observed target and options, and escalation count.
   After one escalation without a resolved root cause, stop and report a blocker
   instead of escalating again.
10. **Keep scheduled ticks no-merge.** A `schedule_task` prompt for unattended
    work names this file explicitly and repeats the no-merge rule. Delete the
    schedule when the stack reaches `PR_READY` or is abandoned.

**Reply:** list each PR with its head SHA, its verdict, the verification
command and result, review state, and what the operator still needs to do, in
place of a merge report.
