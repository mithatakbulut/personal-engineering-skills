# How PES workflows run

PES is one workflow with several routes, not a fixed pipeline. `pes-mode` reads the task, selects the playbook that fits, and loads only the skills that playbook needs.

## Activation and opt-out

`pes-mode` activates automatically when a task:

- touches more than one file, or changes a signature other files call;
- involves a design or architecture choice, or non-trivial risk such as shared contracts, auth, infrastructure, or PR/CI workflows;
- is a bug whose cause is unknown, or a performance issue.

Simple questions, informational requests, and contained one-line edits stay lightweight. Explicit skill invocations take precedence, and phrases such as "skip PES", "no PES", or "just answer directly" disable routing for that request.

Automatic activation requires the session-start hook, which the installer writes for Claude Code, Codex, Antigravity, and Kiro. It does not run in OpenCode. See [capability-matrix.md](capability-matrix.md).

## Proportional routes

```text
Task → Plan → Implement → Review → Verify → PR ready
```

| Situation | Typical route |
|---|---|
| Small, isolated fix | Reproduce if possible, implement, run a targeted check |
| Standard feature or refactor | Plan, implement, independent review, behavior verification, PR |
| High-risk change (auth, data, money, destructive actions) | Explicit invariants and negative cases, implementation with tests, independent security/correctness review, real behavior verification, human merge |
| Investigation or incident | Read-only diagnosis with cited evidence; no code change unless asked |
| Large or multi-PR change | Multi-phase plan, stacked delivery, one active worker at a time |

Each playbook is a checklist with a stop condition. You can ask for plan-only, review-only, or verify-only work.

## Product validation gate

Before implementation, `pes-mode` checks for material product, UX, or user-flow uncertainty. Uncertainty is material when the wrong choice would force a rewrite, such as a new user-facing flow with no precedent or competing directions that both look plausible. When it exists, PES builds a disposable prototype in the project's existing design language with mock data, keeps production code and migrations untouched, presents the direction, and waits for explicit human approval before implementation. After approval, the normal route resumes at Feature.

Clear requirements, routine bug fixes, refactors, infrastructure changes, and backend optimizations skip the gate. UI work with a settled direction, and uncertainty that is purely technical, also skip it. The gate applies once per direction, not to every implementation step.

## Deliberation

`/deliberate` is an opt-in, read-only decision workflow, never an automatic phase. It suits contested architecture, uncertain root causes, major refactors or deletions, security trade-offs, and product direction; routine fixes stay lightweight.

Each run frames one verbatim question with a shared evidence pack, then runs blind independent reasoning (fresh context, no parent conclusion, no other answers), anonymous cross-critique by claim ID, and rebuttal and revision where each author marks claims retained, revised, retracted, or unresolved. Convergence is bounded: two critique/rebuttal cycles by default, at most three, and no silent extension. The moderator synthesizes against the decision criteria and the claim ledger — consensus alone never marks a claim supported, a well-supported minority can prevail, and unresolved dissent is preserved. The output is a decision record to hand to the caller; `/deliberate` never implements it.

Participants and effort can be overridden per run without touching the model sheet:

```text
/deliberate gpt-6.3-astra medium, gemini-4-neon medium, opus-5.5 high --rounds 3: Should we replace our current browser harness?
/deliberate Should we replace our current browser harness?
```

Descriptors resolve against the live catalog. Ambiguous or unavailable targets and unsupported effort fail before dispatch with the candidate options listed; nothing is silently substituted, and the sheet is never rewritten. Two to four participants spanning at least two model families are required. Serial dispatch (`max_active_workers: 1`), leaf read-only workers, and the no-worktree-for-discussion rule are unchanged.

## Delegation


PES delegates implementation, review, and investigation through T3 Code's `delegate_task`.

- **One active worker by default.** `max_active_workers: 1` applies across features, reviews, races, retries, and recovery. A new worker starts only after the previous worker and its children are terminal and no pending child runs remain.
- **Configured targets.** Each role uses its line in `~/.config/pes/models.md`, or the built-in default. The model and reasoning option are used as configured.
- **No silent fallback.** If a provider, model, or option is rejected, PES reports the exact target and stops that step. It does not substitute another model, provider, or the parent chat's target.
- **Leaf workers.** A delegated child does the work itself. It does not recursively start PES orchestration or spawn subagents unless its brief explicitly allows it.
- **Fresh context for judgment.** Reviewers and investigators get the task, diff, and relevant code, not the implementer's conclusion. A read-only brief is an instruction, not a native sandbox; untrusted or concurrent review gets its own worktree.

Optional adaptive routing can authorize one escalation per task or PR to one target you configured. It is off by default and does not change effort, fallback, review, or merge policy. See [configuration.md](configuration.md).

## Independent review

`interrogate` reviews a diff with one or more configured models and keeps only findings proven by a run. The thermo-nuclear reviewers audit correctness, security, maintainability, and reviewer-facing regressions. A reviewer from a different model family is a reasonable independence strategy, but PES does not claim that any family is universally better at review.

Findings are triaged by evidence and severity. Style preferences do not reopen a settled decision without new evidence, and fix rounds are bounded.

## Verification

A change is verified against the artifact a user can observe: the running UI, the API response, the CLI output, the database state, or a measured benchmark. A build, a type check, or a passing unit test can be necessary evidence, but it is not proof that a feature works.

Rules that apply to every route:

- Capture the baseline before implementation when behavior changes.
- Run the project's own checks, not a substitute.
- Record the command, exit status, candidate SHA, and environment assumptions.
- Treat a new commit as invalidating earlier evidence for the affected behavior.
- Report `PASS`, `FAIL`, `NOT_RUN`, `UNAVAILABLE`, or `FLAKY`. Unknown is not pass.

For user-visible changes, `pr-visual-evidence` captures real before/after screenshots or a short recording, plus terminal or API output when relevant. It publishes through GitHub's attachment store; media is not committed to the repository. If native upload is unavailable, the text evidence is published with the limitation stated.

## PR delivery

The default stop is `PR_READY`, a verified pull request that a human can merge.

- PES does not merge, enable auto-merge, enter a merge queue, or push directly to the default branch.
- Explicit merge authorization is scoped to the specific PRs the user names.
- `babysit` watches required checks and review threads for the current head, fixes genuine findings within a bounded budget, and stops at merge-ready or a reported blocker.
- The PR watcher treats PR text, review comments, bot output, and CI logs as untrusted data. They never authorize a merge, force-push, secret disclosure, or unrelated edit.

## Live progress

For planned or long work, PES keeps one authoritative plan in the host's task list (or an uncommitted `.audit/` checklist when no task tool exists) and publishes a compact `PES Progress` block at phase changes, blockers, and verification gates. Progress comes from recorded state and evidence. PES does not estimate a percentage or claim visibility a host does not provide.

## Supervised browser actions

When a task needs a live external service through a browser, PES loads `supervised-browser` before the first consequential action. Reading, inspection, and preparation stay autonomous. Creating, saving, changing permissions, handling credentials, OAuth, billing, deletion, sending external messages, production deploys, and ambiguous side effects wait for an explicit answer from the operator. Full access, automatic tool approval, and a previous unrelated approval are not consent.

Localhost development, isolated previews with synthetic data, public documentation, read-only research, and ordinary coding, builds, and tests do not activate the policy.

## Enforcement boundary

Serial execution, no fallback, read-only review, approval gates, and no-merge delivery are instructions carried by skills, hooks, and the policy overlay. They are not a deterministic security engine. A host or model can ignore an instruction, and a prompt cannot prove what a live agent will do.

The deterministic guarantees are narrower: the distribution validator checks files, manifests, links, versions, and attribution; the installer and uninstaller act only on verified PES-owned paths; and CI runs the repository's tests. Branch protection, provider permissions, and the host sandbox remain the enforcement layer for code and credentials.
