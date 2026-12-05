# Evaluation

PES is used on real tasks. This page records how to evaluate it without turning a small pilot into a marketing claim.

## Field log

Copy one block per task. Keep it in a private file; it may contain repository names and operational details.

```markdown
### Task: <repo / issue or short title> (<YYYY-MM-DD>)
- Route: <pes-mode playbook or explicit skill>
- Coordinator: <provider/model and reasoning option, or unknown>
- Workers, in order:
  1. Role: <role> | Target: <provider/model option> | executedModel: <value or unknown> | Outcome: PASS / FAIL / INTERRUPTED
- Adaptive routing: on / off | Trigger and rationale | Requested and observed target | Escalations
- Serial compliance: one active worker at a time? yes / no
- Discovery: missing skill, shadowing, or OpenCode path issue? none / details
- Verification: command, exit code, artifact, and whether it was tied to the final head SHA
- Independent review: used? yes / no | findings that changed the code
- PR outcome: PR_READY / DRAFT / BLOCKED / N/A | merge prevented? yes / N/A
- Observed friction: <exact symptom, or none>
- Smallest fix: none | policy or sheet change | project test or AGENTS.md | upstream issue | new skill
```

Look for recurring friction before adding infrastructure. One bad task is an anecdote; the same deficiency in two real tasks is a candidate for a fix.

## Comparing routing policies

Hold the repository, task class, base SHA, verification command, and review profile constant. Change only the sheet.

Record:

- **Time to verified PR**, from first dispatch to `PR_READY`.
- **Review-fix rounds**, counting each verified finding that produced a new head.
- **Cost and quota** where the host reports them. Otherwise record `unknown`; do not infer a saving.

Report medians over comparable tasks and name confounders such as task difficulty, provider latency, and flaky checks. A change that also alters effort, review depth, or serial settings measures those changes, not routing.

## Benchmark design

A larger comparison is optional and has not been run for this release. If you run one:

- **Systems.** A: vanilla T3 Code with ordinary repository instructions. B: T3 Code plus the pinned upstream port. C: B plus the PES overlay. Freeze the exact selection before the first run.
- **Application.** A small auth app with login, registration, sessions, roles, and seeded data. Unit, integration, and browser checks; isolated test mail; no real credentials.
- **Tasks.** Input validation, remember-me, session expiry, password reset, role access, middleware refactor, a broken UI flow that visible tests miss, and fault-injected cases for stale evidence, verifier outage, and missing required evidence.
- **Protocol.** One active run and one active worker at a time. Fresh checkout, session, database, and browser profile per run. Same task text, base SHA, tool access, model targets, and budget for comparable roles. Rotate system order. Record requested and observed settings.
- **Metrics.** Verified success, false delivery, false block, correct block, regressions, human intervention, cost, and elapsed time. Report counts and denominators, not percentages alone. Keep unknown usage unknown.
- **Decision rule.** Pre-register a meaningful improvement threshold with the owner. If C is not materially better than B, remove the custom additions. If B does not help against A, revisit the workflow scope.

Use a simple runner and JSONL or Markdown reports. Logs must not contain provider credentials or production secrets, and only sanitized evidence is published. Small pilots cannot establish general superiority; report them as pilots.
