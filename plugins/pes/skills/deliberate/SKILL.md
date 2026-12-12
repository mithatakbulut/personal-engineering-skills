---
name: deliberate
description: "Run a read-only, evidence-driven multi-model deliberation before committing to a contested engineering decision: blind independent reasoning, anonymous cross-critique, rebuttal and revision, then an evidence-weighted synthesis. Use for /deliberate, 'deliberate', 'multi-model debate', 'council', or when a decision needs independent models to challenge each other before implementation. Opt-in only; routine fixes stay lightweight."
disable-model-invocation: true
---

# Deliberate

Decide what to do and why, through independent reasoning, mutual critique, and revision. The output is a decision record, not code. Do not implement automatically; return the decision to the caller, who may explicitly continue through the appropriate **pes-mode** playbook.

Open a todolist with one entry per phase (Frame, Blind reasoning, Cross-critique, Rebuttal and revision, Synthesis) before launching anything.

| Skill | Responsibility |
| --- | --- |
| `deliberate` | Decide what to do and why through independent reasoning, mutual critique, and revision |
| `architect` | Choose types, signatures, and module boundaries |
| `arena` | Generate competing artifacts, judge and synthesize them |
| `interrogate` | Attack a change or design and retain findings proven by execution |
| `swarm` | Parallel coverage or candidate generation |

Keep those skills intact. Unlike `arena`, participants here must respond to critiques of their own arguments. Unlike `interrogate`, this workflow may retain unresolved design trade-offs and explicitly unverified hypotheses without representing them as findings.

Use `deliberate` for contested architecture, uncertain root causes, major refactors or deletions, security trade-offs, and product direction. Routine fixes and straightforward questions should remain lightweight and do not earn a deliberation.

## Invocation and per-run overrides

```
/deliberate [<model descriptor>, ...] [--rounds N]: <question>
/deliberate <question>
```

Examples (natural-language descriptors, not literal provider IDs):

```text
/deliberate gpt-6.3 Astra medium, antigravity 4 neon medium, opus 5.5: Should we replace our current browser harness?
/deliberate gpt-6.3-astra medium, gemini-4-neon medium, opus-5.5 high: Should we replace our current browser harness?
/deliberate Should we replace our current browser harness?
/deliberate gpt-6.3-astra high, gemini-4-neon xhigh, opus-5.5 high --rounds 3: Should we redesign our authentication system?
/deliberate astra medium, neon medium: Is this architecture overengineered?
```

Host syntax: Claude Code `/pes:deliberate <args>`, Codex `$pes:deliberate <args>`, Antigravity and Kiro `/deliberate <args>`, OpenCode the absolute `SKILL.md` path in the brief followed by the same arguments. The arguments after the skill name follow this grammar on every host; no custom CLI is involved.

### Parsing the arguments

1. **Candidate prefix.** Take the text before the first `:`. Strip a trailing `--rounds N` from it when present (`--rounds` may also be the whole prefix). Split the rest on commas into segments. A segment is **descriptor-shaped** when it is one to five words of letters, digits, `.`, `-`, or `/`, optionally ending in an effort label (`low`, `medium`, `high`, `xhigh`) or a provider reasoning value the catalog lists.
2. **Recognition.** The candidate prefix is a model-selection prefix only when every segment is descriptor-shaped **and** every segment resolves (step 3). If any segment is not descriptor-shaped, the whole argument is the question (question-only mode); ordinary prose containing commas or colons is never interpreted as model names. If every segment is descriptor-shaped but some segment fails to resolve or resolves ambiguously, stop before dispatch: that is a user-signalled selection that cannot be honoured, and reinterpreting it as a question would silently discard it. Report the segment, the matching or candidate targets, and ask for a correction.
3. **Resolution.** Resolve each descriptor's name part against the live `orchestrator_capabilities` catalog (searching omitted models) and the targets configured in the model sheet. Accept an exact `<providerInstanceId>/<modelId>`, a provider-qualified name, or a name that matches exactly one catalog model by ID or display name, across segments by descriptor order. Never silently substitute a different model, provider, or parent target. Zero matches is an unavailable target; more than one distinct target is ambiguous. Report the relevant options and request a correction before dispatch in both cases.
4. **Effort.** Translate an effort label to that provider's exact reasoning option ID and value from the catalog (for example `effort` on Claude, `reasoningEffort` on Codex and Grok, `thought_level` on Antigravity, `variant` on OpenCode). An unsupported effort value is an error: list the values that target supports and stop; never downgrade effort silently. When effort is omitted, use the descriptor target's configured sheet effort when it came from the sheet, otherwise the provider's supported default; disclose the resolved option either way.
5. **Rounds.** `--rounds N` sets the maximum number of critique/rebuttal cycles: an integer from 0 to 3. The default is 2. A value outside that range is an error, reported before dispatch. Do not silently extend the budget.
6. **Participants.** Two to four participants per run. Fewer than two, or more than four, is an error before dispatch. Explicit descriptors **replace** the configured participant list for this run; they never add to it. With two or more concrete targets, they must span at least two model families (a family is the first segment of the model ID's last `/` part, except Fable `claude-fable-*`, which is its own family); an all-one-family selection is an error naming the families found. An `inherit-parent` or `auto` participant carries no known family and does not count toward the two.
7. **Question.** Everything after the prefix's delimiter colon is the question, preserved verbatim, including subsequent colons and punctuation. In question-only mode the entire argument is the question, verbatim.

Precedence: explicit per-run model, effort, and round overrides > configured PES defaults > built-in defaults. Overrides apply only to the current deliberation and **never rewrite the model sheet or any persistent configuration**. Question-only invocations use the `deliberate participants` sheet line (or its default) and the configured moderator.

Before the first dispatch, echo the resolved run: each participant's exact `<providerInstanceId>/<modelId>` plus option pairs (or `inherit-parent`), the moderator, the round limit, and the call budget from the formula below.

## Roles and dispatch rules

- **Participants** come from the `deliberate participants` line in the model sheet, by default the entries in [Models](#models), unless per-run descriptors replace them. **Moderator** comes from the `deliberate moderator` line, by default the first entry in [Models](#models) that is not also a participant in this run; walk the list in order. The moderator target must not equal any participant target in the same run. When no eligible moderator entry exists, the coordinator synthesizes in-thread and the decision record states that explicitly.
- Reload the model sheet immediately before each new delegation, including each participant seat, and resolve that run's role from the fresh sheet. Per-run overrides are resolved once, echoed, and then held fixed for the run; a sheet change mid-run does not retarget a live seat.
- **No automatic model fallback.** If `delegate_task` rejects a resolved target, report the rejected target and error. Never substitute another model, provider, effort, or the parent chat. A rejected or silent participant is a dropout (below); synthesis must not claim a complete cross-model debate when required participation was unavailable.
- **Serial by default (`max_active_workers: 1`).** Dispatch at most one participant at a time, confirming terminal status and no pending child runs via `task_status` before dispatching the next. Sequential dispatch still preserves blindness in round one because no participant sees another's answer. Parallel dispatch only when the user explicitly requests parallel execution.
- Participants are **leaf, read-only** workers: inspect only, change no file, start no subagent unless the brief explicitly names one. The brief also states: no production edits, commits, pull requests, merges, deploys, or live-service writes. A read-only brief is a behavioural instruction, not a sandbox; give untrusted inspection its own disposable worktree per **pes-mode**'s dispatch rules and check claims against evidence rather than trusting them as a permission boundary.
- **Do not create worktrees simply for discussion.** Use isolation only when a probe actually needs writable state, or existing PES policy requires it for that probe.
- **Call budget.** One blind call per participant, two calls per participant per critique/rebuttal cycle, plus at most one moderator call: `participants × (1 + 2 × rounds) + 1`. Report actual time, token, or cost usage only when the host reports it; otherwise report it as unavailable. Never estimate it.

### Dropout and incomplete debates

A participant that fails, is rejected, or produces no output is recorded as a dropout with the exact target and error or absence. Continue only while at least two participants remain; below two, stop and report an incomplete debate. The decision record names every dropout, rejected target, and round each participant completed, and any synthesis produced after a dropout is labelled incomplete coverage, never a complete debate.

## Phase 1: Frame

Establish, before any dispatch:

1. The exact question, preserved verbatim, with no preferred conclusion seeded.
2. Scope and out-of-scope items.
3. Constraints: repository revision (commit SHA), relevant paths, decision criteria, and non-negotiable limits.
4. The shared evidence pack: pointers to the files, diffs, docs, measurements, or prior findings every participant may inspect. Evidence pointers, not conclusions. Do not include the parent's recommendation, a summary judgement, or any participant's prior answer.
5. The stop budget: resolved participants and efforts, round limit (default 2 cycles, hard maximum 3), and the call-budget formula.

Every participant receives the same brief in a fresh context.

## Phase 2: Blind reasoning

Wait for every participant's blind response to be terminal before any critique is distributed; this barrier is what makes round one blind.

Brief each participant with exactly this shape:

> You are participant <label>, reasoning independently. Decide the question below from the shared evidence only. You will not be shown other participants' answers, and no preferred conclusion exists.
>
> Question: <verbatim question>
> Scope: <scope and out-of-scope items>
> Constraints and decision criteria: <constraints, revision, criteria>
> Shared evidence: <file paths, diffs, docs, measurements to inspect>
>
> Inspect only; change no file; start no subagent. Return: (1) your recommendation; (2) material claims numbered C1, C2, ... — each with the claim, its evidence reference, its assumptions, and what would refute it; (3) alternatives you considered and rejected, with reasons; (4) material risks; (5) unknowns and the evidence that would resolve them; (6) what evidence would change your recommendation.

Assign stable anonymous labels (Author A, Author B, ...) and claim IDs (`C-A-1`, ...) as responses arrive. Keep the mapping from label to resolved target in the moderator's ledger only; participants never learn which target wrote which packet. Reorder anonymized packets before circulation so position carries no signal.

## Phase 3: Cross-critique

After all blind responses are terminal, distribute the anonymized claim packets — labels and claim IDs only, no model names, provider names, or ordering by reputation — and brief each participant:

> Author <label>'s position, anonymized, follows. For each claim ID: state agreement or disagreement, then give the counterexample, missing evidence, or alternative explanation behind any disagreement, with an evidence reference where one exists. Raise missing risks and unexamined alternatives. Do not rank authors, do not vote, and do not treat the number of participants holding a view as evidence. Tag any new claim `N1`, `N2`, ... with its evidence reference. Inspect only; change no file.

No ranking by model reputation, and no vote counts as evidence at any phase.

In repeat cycles, circulate each author's **updated** position — revised claims with their dispositions, new `N` claims, and the evidence-check results — not the original blind packets. Authors critique the positions as revised; blind packets stay in the ledger as round-zero record only.

Where a factual dispute is material and resolvable in scope, run the evidence check now: one read-only probe (source inspection, official docs, existing tests, or a read-only command) whose result is appended to the ledger with its exact command and output. A probe that needs writable state follows existing PES isolation and approval policy, is disposable and bounded, and is recorded as such; by default there is no write-required probe.

## Phase 4: Rebuttal and revision

Return each author their own original response plus the anonymized critiques of their claims. Brief:

> Respond to the material objections to your own claims. For each of your claim IDs, mark exactly one disposition — **retained**, **revised**, **retracted**, or **unresolved** — with the reason and any new evidence reference. Concede where the objection holds; defend only with evidence, not emphasis. State your revised recommendation and what changed and why. Inspect only; change no file.

Do not force concessions. A claim marked unresolved stays unresolved in the ledger; synthesis inherits that status.

## Convergence

Stop when any of these holds, and record which one stopped the run:

- A cycle produces no materially new objections and no new evidence.
- Remaining disagreements cannot be resolved within scope or available evidence.
- The round budget is exhausted (default 2 critique/rebuttal cycles; per-run `--rounds` up to the hard maximum of 3).
- Fewer than two participants remain (dropout; see above).

Do not silently extend the budget past the echoed round limit.

## Phase 5: Synthesis

The moderator evaluates claims against the evidence and the decision criteria from Phase 1, not against votes or rhetorical persuasiveness. A well-supported minority position can prevail, and a unanimous answer is not proof: **consensus alone cannot mark a claim supported** — `supported` requires an evidence reference in the ledger. Where evidence is insufficient, say so and keep the claim `unverified` or `contested`. Separate fact from inference in every section.

If no moderator target is eligible or the moderator dispatch fails, the coordinator synthesizes in-thread; record the rejected target and error, or the absence of an eligible moderator, in the run record. That is a labelled degradation, never a silent substitution.

### Output contract

Return one decision record containing:

- **Question and constraints**: the verbatim question, scope, constraints, and decision criteria.
- **Recommendation**: the recommended decision, or conditional alternatives when the evidence supports more than one branch — including an explicit no-consensus outcome when participants' final positions still diverge on material points. State the rationale against the criteria.
- **Claim ledger**: one row per claim — claim ID, claim, evidence/reference, status (`supported` / `refuted` / `unverified` / `contested`), and the material objections against it.
- **Revision history**: per author label, initial position → final position, each disposition (retained, revised, retracted, unresolved), and what changed and why.
- **Remaining dissent**: minority positions preserved verbatim in substance, unresolved trade-offs, assumptions, and the specific evidence that would resolve each open point. When a minority position prevails, name the evidence that carried it; when the majority is not followed, say why.
- **Rejected alternatives**: each alternative considered and the reason it was rejected.
- **Next steps**: proposed next steps and, when the decision concerns a code change, implementation constraints and verification criteria. Hand off; do not implement.
- **Run record**: participants with resolved targets and option pairs (or `inherit-parent`), the moderator or the coordinator-synthesis note, rounds completed, stop reason, dropouts and rejected targets, coverage gaps, and usage metrics where the host reported them, otherwise `unavailable`.

## Models

Role defaults on T3, stamped from `plugins/pes/models.json`. A role line in the model sheet overrides each one. The sheet is `~/.config/pes/models.md` (`$XDG_CONFIG_HOME/pes/models.md` when that is set), one per machine, and `/pes-setup` writes it. When it is missing, read `pes-models.md` in the host's config directory (`$CLAUDE_CONFIG_DIR` or `~/.claude` on Claude Code, `$CODEX_HOME` or `~/.codex` on Codex). An entry is `<providerInstanceId>/<modelId>` plus `<optionId>=<value>` pairs, and it maps onto `delegate_task`'s `target`, with the provider instance as `providerInstanceId`, the model as `model`, and the pairs as `options`. It splits at its first `/`, so a model ID with its own `/`, such as OpenCode's `<provider>/<model>`, is written whole after it. Option IDs differ per provider, so take them from `orchestrator_capabilities`. `inherit-parent` or `auto` omits `target`.

- deliberate participants: `claudeAgent/claude-fable-5-2 effort=high`, `claudeAgent/claude-opus-5-5 effort=high`, `antigravity/gemini-4-neon thought_level=xhigh`
- deliberate moderator: `claudeAgent/claude-opus-5-5 effort=high`, `antigravity/gemini-4-neon thought_level=xhigh`

## Prior art and evaluation

Protocol lineage: [Multiagent Debate (Du et al.)](https://composable-models.github.io/llm_debate/) and the [AutoGen multi-agent debate pattern](https://microsoft.github.io/autogen/stable/user-guide/core-user-guide/design-patterns/multi-agent-debate.html). PES differs by grounding every claim in repository evidence and by carrying the ledger, dissent, and revision history into an auditable decision record.

Improvement over a single model or a single synthesis is a hypothesis, not a guaranteed benefit. Compare arms A (strong single model), B (same model plus self-critique), C (independent models plus one synthesis), and D (bounded multi-round deliberation) on grounded decisions with fixed evidence and blinded review, measuring verified correctness, missed risks, unsupported claims, latency, calls, and cost where available. The protocol and the pilot record live in `docs/evaluation.md` in the PES repository.
