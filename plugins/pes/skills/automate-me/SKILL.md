---
name: automate-me
description: "Use for \"automate me\", \"create/update/refresh my -mode skill\", \"turn/capture my preferences or working style into a skill\", or wanting agents to follow how the user works. Drafts or revises a personal -mode skill via skill-creator + unslop, optionally pulling fresh evidence from recent transcripts."
disable-model-invocation: true
---

# Automate me

A guided flow for turning the user's working conventions into a skill agents will follow. The output is one `-mode` skill tailored to them (e.g. `jay-mode`, `priya-mode`).

This skill orchestrates three others: an inline mining pass (see step 1), the harness's skill-authoring skill (`skill-creator` where installed, else the Agent Skills format), and the **unslop** skill (prose discipline). It sequences them. It doesn't replace them.

## Flow

### 0. Check for an existing skill

Look recursively for `*-mode/SKILL.md` in the project's and the user's skills directories (`.claude/skills/` and `~/.claude/skills/` on Claude Code, `.kiro/skills/` and `~/.kiro/skills/` on Kiro, `.agents/skills/` and `~/.agents/skills/` on Codex and most other harnesses) matching the user's handle. Mode skills can live in a personal category directory (`<skills dir>/<handle>/`), not only at the top level. If one exists, confirm intent with a multiple-choice question (`AskUserQuestion` on Claude Code, numbered options in plain text elsewhere) (unless they already said "update my skill" or similar):

- Update the existing skill (default for repeat runs)
- Start fresh (rare, ask why before doing it)

Update mode changes the rest of the flow:
- Step 1 mines only history since the skill was last edited (`git log -1 --format=%cI <path>`), or, when the incremental learning loop below is in use, only digests `tools/learn-scan.mjs` extracted since its composite cursor that are not yet in the state's mined ledger. The extraction cursor is `(updated_at, thread_id)`, oldest-first, and advances only over written digests; mining completeness is tracked separately in `mined_digests` (record each digest you actually mine with `learn-scan.mjs mark-mined`), so an interrupted inference run never orphans extracted digests. Never re-mine a digest already in the mined ledger.
- Step 2 asks what's changed or missing, not what to capture from zero.
- Step 4 edits the existing file in place. Preserve sections the user hasn't contradicted. Revise ones with new evidence. Add new sections only for genuinely new rules.

### 1. Mine their history

Locate this project's conversations before fanning out. They are T3 threads: `t3_thread_list` lists them newest first and `t3_thread_search` searches them, both within this thread's project. Use only that project. Don't search other projects. That crosses workspace boundaries and reads private chats from unrelated projects.

Survey recent agent conversations within that scope for recurring patterns. Dispatch subagents across slices of history (e.g. last 2-4 weeks, split into 3 slices so each has enough material) sequentially (`max_active_workers: 1` by default; parallel only when the user explicitly requests it), using the configured model and reasoning option per the Subagents section of the **pes-mode** skill. Each slice mining subagent reads, with `t3_thread_read`, the threads the parent lists for its slice, looks for the signals below, and returns a short structured list of patterns it saw with evidence pointers. Default signals worth hunting:

- Response preferences (length, tone, format, "dumb it down" corrections)
- Delegation habits (subagents, models, specialized workflows, parallelism)
- Verification posture (what "done" means, unit tests vs live repro, reviewers)
- Code and prose discipline (style, principles cited, lint/format tools)
- Process conventions (worktrees, commits, PRs, review/merge tooling)
- Meta preferences (fixing skills mid-task, proposing new ones)

Cross-check across slices before elevating a signal. Patterns seen in 2+ slices are high-confidence. Lone signals are weak and usually get dropped.

### 2. Ask the user directly

Mining misses intent that hasn't come up yet. Ask a structured multiple-choice question (`AskUserQuestion` on Claude Code, numbered options in plain text where the harness has no question tool) rather than asking the user to type from scratch.

Shape: one or two questions with 4-6 options each, `allow_multiple: true` for category questions. Start broad ("Which areas matter most?"), then follow up on selected areas with specific options. After the structured rounds, one free-form chat question catches anything the options missed.

Don't dump 20 questions.

### 3. Cluster findings

Group the combined signals into sections. Common ones (use only what applies):

- **Response style**: length, tone, format.
- **Autonomy**: how much to do without asking, MCP tool use.
- **Understand first**: which skills to reach for when scoping or investigating a change.
- **Subagents**: default, parallelism, model-to-task, specialized workflows.
- **Prose / code discipline**: principles, lint tools, style guides.
- **Review and verify**: repro posture, verification skills, live-testing tools.
- **Process**: git worktrees, commits, PRs, review/merge tooling.
- **Skills**: skill-authoring habits, fix-the-skill-first, proposing new skills.

The **pes-mode** skill shows the shape. Read it for granularity. Don't copy its content. The user's rules are not the same as pes-mode's.

### 4. Draft the skill

Use the harness's skill-authoring skill (`skill-creator` where installed) to author the skill. Placement:

- Path: preserve an existing mode skill's category. For a new mode, use `<skills dir>/<handle>/<handle>-mode/SKILL.md` when the repo has an established personal category for that handle. Otherwise default to `<skills dir>/<handle>-mode/SKILL.md` in the project, or in the user's skills directory if the user prefers a personal skill. `<skills dir>` is `.claude/skills` on Claude Code, `.kiro/skills` on Kiro, and `.agents/skills` elsewhere.
- Handle: the user's first name or chosen identifier.
- Frontmatter `description`: trigger on their name + `/<handle>-mode` + "work in their style", not on generic keywords like "write code" or "review PR".
- Frontmatter formatting: follow `skill-creator`'s YAML rules. Keep `description` as one YAML scalar. Quote it or use `description: >-` with indented continuation lines when punctuation or wrapping requires it.
- Frontmatter `disable-model-invocation: true` by default. Opt out only if the user explicitly wants their mode to apply on every turn.

### 5. Iterate on prose

Apply the **unslop** skill and `skill-creator`'s writing guidelines to every line.

Show the draft to the user and take feedback. Expect multiple iterations. Cut ruthlessly. A mode skill is not a manual.

### 6. Land it

Work in a worktree off main. Commit and open a PR. Don't push to main directly.

## Incremental learning loop (optional, proposal-only)

`tools/learn-scan.mjs` extracts sanitized digests of new/changed threads **locally** (read-only SQLite → disk files, secrets redacted first). Reading those digests afterward is **remote model inference** inside the operator's own T3 session — never describe it as local, and run it only on providers and project scopes the operator authorized in `~/.config/pes/learning.json` (the scanner refuses to run without that config). Before mining any digest, establish this session's provider (for example `t3_thread_configure` with no threadId) and verify it with `learn-scan.mjs check-provider --provider <id>`; if the provider cannot be established or is not authorized, stop (fail closed) and do not mine. Unfinished threads (active runs) are deferred by the scanner without consuming them; shared/private (`guestShare`) threads are excluded. After mining a digest, record it with `learn-scan.mjs mark-mined --file <digest>` so an interrupted inference run resumes from the mined ledger, not from re-extraction.

Findings from a scan go to the proposal queue (`tools/learn-queue.mjs`), never straight into a skill or instruction file. Later verdicts on an accepted proposal append with `learn-queue.mjs evaluate --id <id> --result "..."` without changing its status; evaluators append, they do not rewrite history. Each proposal carries: proposed change, evidence (thread refs), confidence, frequency **and denominator**, overlap with existing functionality, expected benefit, success metric, decision status (proposed/accepted/rejected/deferred/superseded), implementation commit when accepted, and later evaluation results. The queue refuses a repeat of a rejected proposal unless `--new-evidence` cites a thread not already in its evidence. Accepted changes land through the normal git/PR path, so they stay reversible by commit; the queue records which commit implemented each acceptance and what the follow-up evaluation showed (task outcomes and intervention rates, not keyword counts alone).

Hard boundaries: never automatically modify instructions, install skills, resume intentionally interrupted runs, or transmit digests anywhere. Interrupted threads are evidence to read, not work to restart. Scheduling the scan (for example a weekly T3 scheduled task) schedules proposal generation only; applying a proposal always takes the operator's decision.

## Guardrails

- **Don't overfit to one conversation.** A preference stated once and contradicted another time is noise. Require multiple instances before codifying it.
- **Don't be clever.** Restating other skills' contents, inventing metaphors, or writing "poetic" prose for an agent reader is cost without benefit. Keep it operational.
- **Reference, don't inline.** Other skills the user relies on should appear as path references, not pasted excerpts. Same for any principle docs they maintain elsewhere.
- **Keep sections minimal.** Only add a section if the user has a specific, non-default rule there. "Communicate clearly" is not a section. "Short paragraphs. Tables when comparing options. Bullets only when items are genuinely parallel." is.
- **Name conventions generic.** Use "the user" or "the human" in imperatives, not the author's first name.
- **Don't force symmetry.** If a user has no process rules worth writing down, skip the Process section entirely.

## Evaluation

A `-mode` skill is subjective output. A `skill-creator`-style test/iterate benchmark loop isn't useful here. Vibe-check with the user: does it read like them? Did it miss anything? Then ship.

Run a description-optimization loop only if the skill's trigger accuracy turns out to be a problem in practice.

## When not to use

- User wants a task-specific skill (not working conventions): `skill-creator` alone, no mining required.
- User wants to capture one narrow workflow (e.g. "how I write commit messages"). That's a regular skill, not a mode skill.

