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

## Deliberation evaluation

`/deliberate` (arm D below) is a hypothesis, not a proven gain. Evaluate it against the alternatives on the same grounded decisions before claiming any benefit or considering automatic routing.

- **Arms.** A: one strong model, one answer. B: the same model plus one self-critique/revision pass. C: three independent models plus one synthesis (no critique exchange). D: three models plus bounded multi-round deliberation per the `deliberate` skill (blind reasoning, anonymous critique, rebuttal/revision, synthesis).
- **Cases.** About 20 engineering decisions with fixed evidence packs and a known-correct answer or a checkable outcome: contested architecture, uncertain root cause, a major deletion, a security trade-off, and product direction. Include cases where a minority is correct and where consensus is wrong; a deliberation that only follows majorities fails those on purpose.
- **Protocol.** Same question, evidence pack, revision, and decision criteria for every arm. Blind the independent reviewer to the arm. Hold the total call budget comparable across arms where feasible (matched-budget comparison) and report where it is not. Record per run: arm, resolved targets and effort, rounds completed, stop reason, dropouts, wall-clock latency, model calls, token use and cost where the host reports them (otherwise `unavailable`), and the claim ledger.
- **Metrics.** Verified decision correctness against ground truth, missed material risks, unsupported claims (statused `supported` without an evidence reference), preserved correct-minority rate, downstream implementation rework where feasible, latency, calls, tokens, cost. Report counts and denominators, not percentages alone.
- **Decision rule.** Pre-register the improvement threshold with the owner before running. Treat improvement as a hypothesis. If D does not beat A/B/C on correctness or missed risks at comparable budget, keep `/deliberate` opt-in and narrow, or remove it.

### Pilot

A small pilot validates the protocol mechanics only. It cannot establish a quality gain.

- **Case.** One grounded question with a checkable answer from repository evidence, run at 2 participants and `--rounds 1` (the minimum faithful configuration).
- **Checks.** Blind briefs carried no parent conclusion or other answers; critique packets carried labels and claim IDs only; each rebuttal marked every own claim retained, revised, retracted, or unresolved; synthesis separated votes from evidence; no participant wrote a file.
- **Record.** Participants, targets, and effort; rounds and stop reason; dropouts; wall-clock and calls; usage reported or `unavailable`. Exact results are recorded here when the pilot runs; until then this section is a protocol, not a result.
- **Limitations.** n=1 decision, no ground-truth scoring across arms, no matched-budget comparison, and latency dominated by provider queueing. Nothing here supports a claim that deliberation improves decision quality.

#### Pilot run (2026-12-12, coordinator-synthesized)

- **Question.** Should `deliberate` default to 2 critique/rebuttal cycles (hard maximum 3), or to 1?
- **Participants.** Author A: `codex/gpt-6.3-astra reasoningEffort=medium`. Author B: `antigravity/gemini-4-neon thought_level=medium`. Both blind briefs were identical and carried no parent conclusion or other answers; dispatch was serial, one round of `--rounds 1`: blind, anonymized cross-critique, rebuttal, coordinator synthesis. 6 participant calls, no dropouts, no participant wrote a file. Stop reason: pilot round budget exhausted after one cycle with material disagreement remaining.
- **Synthesis.** Both blind responses independently recommended a 1-cycle default, for different stated reasons. After critique, both authors revised their central claims: A revised to "keep the 2-cycle default, tighten the cycle-2 continuation rule"; B kept "default 1" but retracted its conformity claim, narrowed its cost claim to a worst-case ceiling, and adopted a spec fix for repeat-cycle packets. Final positions still diverge on the default: recorded as **no consensus**, with the disagreement narrowed to one unmeasured quantity — whether a second cycle's peer review of revised claims and `N` claims buys decision quality worth its serial cost. The pilot also found a real spec gap (repeat-cycle packets were unspecified); the skill now states that repeat cycles circulate updated positions, not blind packets.
- **Moderator.** Coordinator-synthesized and labelled as such: the default moderator pool's first entry could not run child tasks in this catalog and its second entry was a participant in this run.
- **Usage.** Wall-clock roughly 10 minutes serial including coordination (approximate, inferred from dispatch times, not metered). Token and cost usage: unavailable — the delegate results did not report them.
- **Limitations.** n=1, no ground truth, no matched-budget comparison, participants read the skill text they were evaluating, and one synthesis by the coordinator rather than the configured moderator role. This run validates protocol mechanics (blindness, anonymity, revision, preserved dissent) and nothing about decision quality.
