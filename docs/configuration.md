# Model configuration

PES routes roles, not a single global model. A role is a kind of work, such as implementation, review, or worker execution. Each role resolves to one provider instance, one model, and that provider's reasoning option.

## Two layers

| Layer | Location | Who owns it |
|---|---|---|
| Built-in defaults | [`plugins/pes/models.json`](../plugins/pes/models.json) | Shipped with the plugin. Change it only in a PES contribution |
| Example sheet | [`config/models.example.md`](../config/models.example.md) | A commented example, not active configuration |
| Device sheet | `~/.config/pes/models.md` (`$XDG_CONFIG_HOME/pes/models.md` when set) | You. `/pes-setup` writes it; one per machine |
| Live catalog | `orchestrator_capabilities` | T3 Code. The authority on what a provider can run |

A role with no line in the device sheet uses its built-in default. A role line overrides the default completely.

## Default roles

| Role | Default target |
|---|---|
| `feature, refactoring` | `claudeAgent/claude-opus-5-5 effort=xhigh` |
| `bug-fix` | `claudeAgent/claude-opus-5-5 effort=xhigh` |
| `perf-issue` | `claudeAgent/claude-opus-5-5 effort=xhigh` |
| `hillclimb` | `claudeAgent/claude-opus-5-5 effort=xhigh` |
| `judgment and prose` | `claudeAgent/claude-opus-5-5 effort=xhigh` |
| `arena runners` | Fable 5.2 at `effort=high`, Opus 5.5 at `effort=high`, Gemini 4 Neon at `thought_level=xhigh` |
| `arena cross-judge pool` | Opus 5.5 at `effort=high`, Gemini 4 Neon at `thought_level=xhigh` |
| `swarm workers` | `claudeAgent/claude-opus-5-5 effort=high` |
| `interrogate reviewers` | Fable 5.2 at `effort=high`, Opus 5.5 at `effort=high`, Gemini 4 Neon at `thought_level=xhigh` |
| `deliberate participants` | Fable 5.2 at `effort=high`, Opus 5.5 at `effort=high`, Gemini 4 Neon at `thought_level=xhigh` |
| `deliberate moderator` | Opus 5.5 at `effort=high`, Gemini 4 Neon at `thought_level=xhigh` (first entry that is not a participant in the run) |

These are starting points, not requirements. A default that your provider does not offer is reported when a role uses it; the fix is a sheet line for that role, not a silent substitution. Until you create a sheet, roles use these defaults, so run `/pes-setup` before your first task if they are not the models you want.

## The sheet

```markdown
# pes model configuration (T3). One line per role. Delete a line to fall back to the skill default.
# defaults: 3
# budget: large (xhigh)
feature, refactoring: <providerInstanceId>/<modelId> <optionId>=<value>
bug-fix: <providerInstanceId>/<modelId> <optionId>=<value>
arena runners: <target>, <target>, <target>
interrogate reviewers: <target>, <target>
deliberate participants: <target>, <target>, <target>
deliberate moderator: <target>, <target>
swarm workers: inherit-parent

session hook: on
```

- An entry is `providerInstanceId/modelId` plus the reasoning option that provider exposes. The option IDs differ: `effort` on Claude, `reasoningEffort` on Codex and Grok, `thought_level` on Antigravity, `variant` on OpenCode. Never copy an option name from one provider to another.
- `inherit-parent` or `auto` runs the role on the parent chat's model by omitting an explicit target.
- Panel roles (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`, `deliberate participants`, `deliberate moderator`) take a list. One subagent runs per entry, and the list length sets the fan-out. `swarm` is the exception: it stays serial unless you explicitly request parallel execution.

- A panel should span at least two model families. A family is the first segment of the model ID's last `/` part, except Fable, which counts as its own family.
- `session hook: on|off` controls whether the installer-written hook tells new chats when to activate `pes-mode`.
- The sheet contains provider and model names only. Never put an API key, token, or password in it.

## Set or change it

Run `/pes-setup` (Claude Code `/pes:pes-setup`, Codex `$pes:pes-setup`). It queries the live catalog, asks for a budget, shows the resolved roles, validates every target, and saves atomically with the previous version at `models.md.previous`.

In T3 Code, `/side Configure PES models` (or `/btw Configure PES models`) opens a side chat for a quick change. Ask for a specific role or entry, or "revert the last change". Quick edits preserve unrelated lines and never change a running worker.

To edit by hand, then validate against a catalog dump:

```sh
node plugins/pes/skills/pes-setup/scripts/t3-sheet.mjs ~/.config/pes/models.md <catalog.json>
```

## One provider or several

One provider is enough. Point every role at models that provider offers, or use `inherit-parent` for roles that should follow the chat.

Several providers are useful when you want:

- a different model family for independent review;
- a cheaper model for worker or mechanical steps;
- a stronger model for architecture and final judgment.

PES does not require a specific vendor. It requires that every configured target exists in the live catalog and accepts the options you wrote.

## Reasoning effort

Use the exact option the provider exposes and a value it supports. No role runs above `xhigh`. Opus 5.5 runs at standard speed, so do not write `fastMode`; on T3 that is a priced fast mode. Gemini 4 Neon's levels stop at `xhigh`.

Adaptive effort is off by default. PES does not raise or lower a configured reasoning level on its own unless the sheet records `# adaptive effort: on` or you ask for a different level for a specific task.

## No fallback

If T3 rejects a configured target because the model is unavailable, the provider is disabled, or the target is invalid, PES reports the exact target and error and stops the affected step. It does not substitute another model, another provider, or the parent chat's model.

This is deliberate. A silent fallback makes a review look independent when it ran on the same model, or a task look cheap when it ran on a more expensive one.

Accepted options are echoed by T3; they are not independently attested. `executedModel` is reported on Codex and is `null` on Antigravity and OpenCode, which means unknown, not a failure.

## Adaptive routing

Adaptive model routing is a separate opt-in. It stays off unless the sheet carries both lines:

```markdown
# adaptive routing: on
escalation target: <providerInstanceId>/<modelId> <optionId>=<value>
```

When enabled, `pes-mode` may start one fresh worker on that exact target, once per task or PR, when the work shows evidenced complexity or repeated failure on the same verified root cause. It does not change effort, authorizes no fallback, and does not relax serial execution, independent review, exact-head verification, or the no-merge default. The handoff carries the task, candidate SHA, findings, prior attempts, reproduction, and acceptance criteria.

If the target is rejected or missing from the catalog, PES reports it and surfaces a blocker. If one escalation does not resolve the same root cause, PES stops for operator input instead of escalating again.

## Measure before claiming a benefit

If you compare routing policies, hold the repository, task class, base SHA, verification command, and review profile constant, and change only the sheet. Record time to a verified PR, review-fix rounds that produced a new head, and cost or quota where the host reports it. An unobservable quota is unknown, not a saving. [evaluation.md](evaluation.md) has the log format.
