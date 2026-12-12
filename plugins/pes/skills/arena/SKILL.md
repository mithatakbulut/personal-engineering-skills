---
name: arena
description: "Spawn N parallel candidates at the same task, pick a base, graft the strongest parts of the losers into it. Use for /arena, 'arena this', 'throw it in the arena', or when one attempt at a non-trivial artifact would lock in the wrong shape."
disable-model-invocation: true
---

# Arena

Open a todolist with one entry per phase (Frame, Fan out, Cross-judge, Pick, Graft, Verify) before launching anything.

## Phase A: Frame

Every candidate gets the same prompt, so the prompt is the contract.

1. State the artifact each candidate is producing.
2. Derive the rubric, 3-6 concrete gradeable criteria for what success looks like on *this* task. It is the picker's tool in Phase D. Candidates only see the task.
3. Pick the runners from the `arena runners` line in the model sheet, by default one each on the entries in [Models](#models), using each entry's exact model and reasoning option (adaptive effort is disabled by default per the Subagents section of the **pes-mode** skill). An `auto` or `inherit-parent` entry is the parent model, so omit `target`. **No automatic model fallback:** if `delegate_task` rejects an entry, do not substitute another model or drop/replace silently—report the rejected target and error and stop that runner step. A model's family is the first segment of its ID's last `/` part, such as `claude`, `gpt`, or `gemini`, whatever provider instance serves it, except that Fable (`claude-fable-*`) is its own family. Spawn more for multiple design directions, and repeat one model when the work is generation-bound, not judgment-sensitive.
4. Give each candidate its own output location (a git worktree where possible, otherwise `/tmp/arena-<slug>/candidate-<n>/`), per the **separate-before-serializing-shared-state** principle skill. On T3 that worktree comes from `isolation: "worktree"`, or from `git worktree add` where pes-mode's Dispatch on T3 says so. T3 makes an isolated worktree only once the candidate starts, so its brief names its own worktree as its output location, and its reply names the path.

## Phase B: Fan out

By default (`max_active_workers: 1`), dispatch the N candidates **sequentially**, one `delegate_task` (`mode: "async"`) at a time, confirming terminal status and no pending child runs via `task_status` before dispatching the next candidate (parallel dispatch in one message is used only when the user explicitly requests parallel execution). Give each candidate the task, the path to the shared grounding, its own output path, and instructions to produce the artifact and a short rationale naming the alternatives it considered and what it rejected.

If a candidate produces no output, proceed with N-1 and note the dropout.

## Phase C: Cross-judge

After all Phase B candidates complete, spawn one judge, briefed to inspect only and change no file, from the `arena cross-judge pool` line in the model sheet, by default the entries in [Models](#models), in that order. The judge is never from the parent's vendor, and Fable counts as Claude for that check, so use the first entry from another vendor. An `auto` or `inherit-parent` entry is the parent model. If `orchestrator_capabilities` names no `inheritedModel`, use the first real target and say that the vendor check did not run. If `delegate_task` rejects the selected judge target, report the rejected target and error and stop Phase C (no automatic fallback). The user may then explicitly waive the cross-judge in this thread or name a substitute from the configured pool; record either verbatim in the Phase F note. A waiver never counts as a judge verdict. While you read in Phase D, the judge scores each candidate, by path label, on each rubric criterion and recommends a base.

## Phase D: Pick a base

Read every candidate end to end before picking. Score each against the rubric criterion by criterion, not on holistic feel, and compare with the cross-judge when Phase C ran one. Agreement on the base confirms the pick. Disagreement means one of you is biased or the rubric was ambiguous. Read both rationales before deciding.

Pick the base a future maintainer can extend most easily without breaking invariants. When two feel tied, prefer the cleaner boundary or smaller API, per the Laziness Protocol.

## Phase E: Graft

Walk each losing candidate once more for what is worth porting into the base, usually one or two things per candidate, not most of it. Fold each graft in by hand, per the **redesign-from-first-principles** principle skill, so the result stays coherent under one mental model. Don't paste mechanically.

If the candidates converge on one shape, that is strong agreement. Note it and ship the consensus shape. No graft is needed. If they wildly diverge, Phase A was under-specified. Reframe and re-run rather than averaging the divergence.

## Advisory variant

Use when the user wants opinions or alternatives, not a synthesized artifact in the repo (a jury, a bake-off of positions, generated mockups to choose from). Frame stays Phase A, but every candidate brief is read-only: produce a position and, where the task calls for a visual, an artifact file under its `/tmp/arena-<slug>/candidate-<n>/` path; no repo writes, no graft. Phase C cross-judge is optional and skipped unless asked. Phase D becomes a presentation: agreement matrix (where candidates converge), verbatim dissent, and the artifacts, for the user to pick from. Nothing is implemented from an advisory run until the user picks and a separate implementation step starts. `disable-model-invocation` still applies.

## Phase F: Verify

Verify the synthesized artifact like any other output, per the **prove-it-works** principle skill. If verification finds a problem the arena missed, either Phase A was wrong (re-frame and re-run) or a candidate caught it and you missed the graft (go back to Phase E). Don't paper over it.

## Outputs

One synthesized artifact, with a short synthesis note alongside naming the base and why, the cross-judge's verdict or that Phase C skipped the judge, each graft with its source candidate, what was rejected and why, any convergence or dropouts, and the verification result.

## Models

Role defaults on T3, stamped from `plugins/pes/models.json`. A role line in the model sheet overrides each one. The sheet is `~/.config/pes/models.md` (`$XDG_CONFIG_HOME/pes/models.md` when that is set), one per machine, and `/pes-setup` writes it. When it is missing, read `pes-models.md` in the host's config directory (`$CLAUDE_CONFIG_DIR` or `~/.claude` on Claude Code, `$CODEX_HOME` or `~/.codex` on Codex). An entry is `<providerInstanceId>/<modelId>` plus `<optionId>=<value>` pairs, and it maps onto `delegate_task`'s `target`, with the provider instance as `providerInstanceId`, the model as `model`, and the pairs as `options`. It splits at its first `/`, so a model ID with its own `/`, such as OpenCode's `<provider>/<model>`, is written whole after it. Option IDs differ per provider, so take them from `orchestrator_capabilities`. `inherit-parent` or `auto` omits `target`.

- arena runners: `claudeAgent/claude-fable-5-2 effort=high`, `claudeAgent/claude-opus-5-5 effort=high`, `antigravity/gemini-4-neon thought_level=xhigh`
- arena cross-judge pool: `claudeAgent/claude-opus-5-5 effort=high`, `antigravity/gemini-4-neon thought_level=xhigh`
