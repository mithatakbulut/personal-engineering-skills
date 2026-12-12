---
name: pes-setup
description: Configure which T3 provider and model pes uses per role and at what reasoning budget. Detects the models T3 can run and writes the model sheet that overrides the skill defaults. Use for /pes-setup, "configure pes models", "pes budget", or changing pes's model choices.
---

# PES Setup

Write the model sheet, `~/.config/pes/models.md` (`$XDG_CONFIG_HOME/pes/models.md` when that is set), one per machine. It sets pes's T3 provider and model per role, and every pes skill reads it before it dispatches.

## Native side chat and quick edit

In T3 Code, the user can enter `/side Configure PES models` (or `/btw Configure PES models`) in the composer. T3 opens the side chat; do not attempt to open it with a tool or frontend API. This request activates this skill directly, not pes-mode or an engineering playbook. Configuration is handled in this chat without delegation.

Use quick edit for a request to inspect or change specific assignments, including the side-chat prompt above. Use full setup below only when the user asks for full setup, a budget-wide change, or initial setup. In quick edit:

1. Call `orchestrator_capabilities` and search for requested or existing model IDs omitted from its short list. Show the runnable provider instances, models and their supported reasoning options, and the current role assignments. Read the sheet fresh; if it is missing, explain that full setup is needed. Do not migrate, normalize, or remove unrelated lines.
2. Interpret natural-language changes to a role, including adding, removing, replacing, or reordering entries in `interrogate reviewers`, `arena runners`, `arena cross-judge pool`, `deliberate participants`, and `deliberate moderator`. Preserve all other bytes, including comments, budget, and session hook. Ask only if the intended role or target is ambiguous. Follow the panel and vendor rules in step 3(c), and never invent a model, provider, or option. Do not change a running worker.
3. Copy the current sheet to a baseline temp file, construct a candidate from that baseline, and obtain a fresh catalog as in step 4. Run `node <plugin root>/skills/pes-setup/scripts/t3-sheet.mjs <candidate> <catalog.json>`. Resolve every problem without silently changing unrelated configuration; if an unrelated existing line or default fails validation, explain and ask the user how to proceed. Node and successful validation are required before saving.
4. Save with `node <plugin root>/skills/pes-setup/scripts/save-sheet.mjs save <sheet> <baseline> <catalog.json> <candidate>`. It checks the baseline again, validates, and atomically replaces the sheet while retaining the prior version as `<sheet>.previous`. If the sheet changed, reload and reapply the requested edit. Report the changed assignments. On “revert the last change”, copy the current sheet as the baseline, build a fresh catalog including the previous sheet's targets, and run `node <plugin root>/skills/pes-setup/scripts/save-sheet.mjs revert <sheet> <baseline> <catalog.json>`. Revert validates the prior version and swaps it with the current one. If validation fails, leave the sheet unchanged and explain why. The previous file is recovery history, not an active configuration source.

The helper uses a sibling lock directory; if an interrupted process leaves `<sheet>.lock`, verify no save is running before removing it. Future delegations reload the sheet; existing workers keep their original model. Treat `# adaptive routing: on` and one `escalation target:` line as opt-in settings in quick edit: add, replace, or remove them only when the user asks, keep the target a concrete `<providerInstanceId>/<modelId>` entry with its options (never `inherit-parent`, `auto`, or a list), and validate it like a role entry. Enabling adaptive routing authorizes neither adaptive effort nor model fallback; use the escalation target’s explicitly configured options unchanged.

## Steps

### 1. Detect available models

Call `orchestrator_capabilities`, or `acp-mcp-call orchestrator_capabilities '{}'` where the T3 tools are not exposed. Its provider instances and their models are the dependable source. A target is valid only when its provider instance can run a child task and lists the model. Note each provider's own option IDs and values, such as `effort` on Claude, `reasoningEffort` on Codex and Grok, and `thought_level` on Antigravity. Never write a target you have not seen there. The aliases `inherit-parent` and `auto` are always valid.

### 2. Load current state

The default role-to-target mapping is the sheet shape in step 5 below. If the sheet already exists, read it and treat its `# budget` line and its role values as the current choices. If it does not, read `pes-models.md` in the host's config directory (`$CLAUDE_CONFIG_DIR` or `~/.claude` on Claude Code, `$CODEX_HOME` or `~/.codex` on Codex), where releases before 2.0.0-rc.3 kept the sheet, the same way. Otherwise start from those defaults. A line whose role is not in step 5, such as `hardest tasks`, `architect runners`, `reflect tooling`, or `why investigators`, is from a retired role. Drop it. The opt-in `# adaptive routing` line and one validated `escalation target:` line are not roles: keep them when present, and never add them during full setup. Also drop any value that is not a T3 entry, such as a bare family name, a `claude-` slug, or an `@<level>` suffix, and a `default effort` line. An Antigravity entry's `thinking_level` option becomes `thought_level`, at the same value, where `orchestrator_capabilities` lists `thought_level` for its model.

Older defaults put another Gemini model, then Gemini 4 Neon at a `high` reasoning level, in the panel seat. So in any sheet, a Gemini 4 Neon entry at `high`, or an entry whose model ID's last `/` part matches `gemini-4-*` other than Gemini 4 Neon, in a panel role (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`, `deliberate participants`, `deliberate moderator`) is an old default. Each one becomes Gemini 4 Neon at `xhigh`, on the same provider instance, such as `antigravity/gemini-4-neon thought_level=xhigh`, if `orchestrator_capabilities` with `search: "gemini-4-neon"` lists it there. A Gemini 4 Neon entry at any other level is the user's choice and stays. Tell the user which entries you replaced.

A sheet without the `# defaults: 3` line comes from an older setup. That setup wrote a line for every role, so some of its values are old defaults, not choices. Before step 3, replace these values:

- An `arena cross-judge pool` list of exactly one Fable entry (`claude-fable-*`), one Opus entry (`claude-opus-*`), and one Gemini entry (`gemini-*`), with any provider instance and options, in any order, takes the role's step 5 list. Fable and Opus are one vendor, so the Fable entry could judge only where the Opus entry also could.
- A `# budget: unlimited` line becomes `large`, because no role runs above `xhigh`.
- If the sheet has no `# defaults: 2` line either, each of these values takes the role's step 5 default:
  - `claudeAgent/claude-fable-5-1`, with any options, in `bug-fix`, `perf-issue`, or `hillclimb`.
  - `claudeAgent/claude-opus-5-5`, with any options, in `swarm workers`.
  - In a panel role (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`, `deliberate participants`, `deliberate moderator`), a list of exactly `claudeAgent/claude-opus-5-5`, `codex/gpt-6.1-sol`, and `grok/grok-4.7`, with any options, in any order.

Every other value is the user's choice and stays, including every `inherit-parent` or `auto` value. Tell the user which values you replaced.

### 3. Budget, map, and confirm

**(a) Ask for a budget.** Ask a structured multiple-choice question (`AskUserQuestion` on Claude Code, numbered options in plain text elsewhere). Offer these three options with these exact labels, and name the current budget when the sheet records one. With no sheet, say that `large` matches the skill defaults.

- `large - xhigh reasoning`
- `medium - high reasoning`
- `small - medium reasoning`

**(b) Apply it.** Build the working table from the defaults, and on a re-run keep any role you changed by provider, family, list, or alias (`inherit-parent`, `auto`). Families are the ones Phase A of the **arena** skill defines, so Fable is its own family. Each role has a target effort, which is its default's effort moved by the budget. `large` keeps it, `medium` lowers it one step, and `small` lowers it two steps, on the ladder `xhigh` > `high` > `medium` > `low`. No role runs above `xhigh`, and a target at the bottom of the ladder stays there. Most defaults are at `xhigh`, and each budget label names where those land. Set the reasoning option of every entry in the role, panel entries included, to the role's target, using the option ID that provider lists. If the provider does not offer that value, use its highest value at or below the target, else mark the role as needing a choice. `inherit-parent` and `auto` do not change. So `medium` turns `effort=xhigh` into `effort=high` and `effort=high` into `effort=medium`, and `small` turns them into `effort=medium` and `effort=low`. Opus 5.5 runs at standard speed, so never write `fastMode`, which on T3 is a priced fast mode. Claude lists no `fastMode` for Fable 5.2, and no provider lists a speed option for a Gemini model, so never write one. Gemini 4 Neon's reasoning levels run from `low` to `xhigh` with no `max`, so its seat runs at `xhigh`, its top level. A Gemini 4 Neon entry in a panel role takes its own target, `xhigh` moved by the budget, so `large` keeps `thought_level=xhigh` on Antigravity, `medium` writes `thought_level=high`, and `small` writes `thought_level=medium`.

**(c) Show the roles and confirm.** Show every role with its entry, marking any target not in the detected set as needing a choice. Also list each line step 2 dropped. Ask whether to accept as-is or change specific roles, offering the detected targets at `xhigh` or below plus `inherit-parent` and `auto` (both mean: this role runs on the parent chat's model) as the options. For panel roles (`arena runners`, `interrogate reviewers`, `deliberate participants`) the value is a list, and one subagent runs per entry, alias entries included, so the list length sets the count. Each panel list, and the cross-judge pool and deliberate moderator pools, needs at least two model families among its targets. A model's family is the first segment of its ID's last `/` part, such as `claude`, `gpt`, or `gemini`, except that Fable (`claude-fable-*`) is its own family. `arena cross-judge pool` is also a list, but Arena runs one judge. It tries only values from a vendor other than the parent's, in list order, so order it by preference. Fable and the other Claude models are one vendor. An `inherit-parent` or `auto` value never judges. `swarm workers` is the default target for every worker unless a race or comparison assigns another per arm.

**(d) Ask about the session-start hook.** Ask whether pes's session-start hook should keep telling new chats when to enter `/pes-mode`. Write `session hook: on` or `session hook: off`.

### 4. Validate

Write the candidate to a temp file. Call `orchestrator_capabilities` again and save its result to a temp file as `{"providers": [...]}`, copying verbatim the entry of every provider instance the candidate or the defaults name. Its list is short, so add to each provider's `models` every model the candidate or the defaults name that it omits, as `search` with that model's ID returns it. Run `node <plugin root>/skills/pes-setup/scripts/t3-sheet.mjs <candidate> <catalog.json>`, where `<plugin root>` is the directory that holds this plugin's `skills/`, and fix every line it prints. Every entry's reasoning option must be at `xhigh` or below. Node and a successful validator run are required before saving. A role with no line runs on its default, so add a line for any role whose default this machine cannot run.

### 5. Write the sheet

Save the validated candidate atomically with `save-sheet.mjs save <sheet> <baseline> <catalog.json> <candidate>`. Use a copy of the sheet read in step 2 as the baseline, or `-` if it was absent. The helper follows an existing sheet symlink and rejects a concurrent change. The candidate carries the `# defaults: 3` line and a `# budget` line with the chosen label and the effort that label names. If a different file is already there, run the checker on it and ask before you replace it. The candidate contains the whole file so re-runs stay idempotent. Then replace `pes-models.md` in the host's config directory with a link to the sheet (`ln -sf`), so an older pes reads the same sheet. Step 2 already read what it held. On Codex, remove any pes model rows an earlier setup pasted into `<codex-home>/AGENTS.md`. With every default kept, the sheet reads:

```markdown
# pes model configuration (T3). One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat's model (`delegate_task` omits `target`). Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: large (xhigh)
feature, refactoring: claudeAgent/claude-opus-5-5 effort=xhigh
bug-fix: claudeAgent/claude-opus-5-5 effort=xhigh
perf-issue: claudeAgent/claude-opus-5-5 effort=xhigh
hillclimb: claudeAgent/claude-opus-5-5 effort=xhigh
judgment and prose: claudeAgent/claude-opus-5-5 effort=xhigh
arena runners: claudeAgent/claude-fable-5-2 effort=high, claudeAgent/claude-opus-5-5 effort=high, antigravity/gemini-4-neon thought_level=xhigh
arena cross-judge pool: claudeAgent/claude-opus-5-5 effort=high, antigravity/gemini-4-neon thought_level=xhigh
swarm workers: claudeAgent/claude-opus-5-5 effort=high
interrogate reviewers: claudeAgent/claude-fable-5-2 effort=high, claudeAgent/claude-opus-5-5 effort=high, antigravity/gemini-4-neon thought_level=xhigh
deliberate participants: claudeAgent/claude-fable-5-2 effort=high, claudeAgent/claude-opus-5-5 effort=high, antigravity/gemini-4-neon thought_level=xhigh
deliberate moderator: claudeAgent/claude-opus-5-5 effort=high, antigravity/gemini-4-neon thought_level=xhigh
session hook: on
```

### 6. Confirm

Tell the user the sheet was written and that it applies to future delegations, including in active coordinators; running workers retain their model. Re-running this skill updates it.

### 7. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*` skill, or an existing harness). If not, offer once: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with /create-verification-skill." On yes, read [`../create-verification-skill/SKILL.md`](../create-verification-skill/SKILL.md) from this file and follow it. Do not call the Skill tool for it, since that tool refuses a skill only the user may invoke. On no, move on without pushing.

### 8. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with /create-formal-verification-skill." On yes, read [`../create-formal-verification-skill/SKILL.md`](../create-formal-verification-skill/SKILL.md) from this file and follow it. Do not call the Skill tool for it, since that tool refuses a skill only the user may invoke. On no, move on without pushing.
