<EXTREMELY_IMPORTANT>
You have pes, the default software engineering workflow for T3 Code.

Automatically activate `pes:pes-mode` for software engineering tasks without requiring an explicit slash command when a task meets any of these:

- it touches more than one file, or changes a signature other files call
- it involves a design or architecture choice, or non-trivial risk (shared contracts, auth, infra, PR/CI workflows)
- it is a bug whose cause is not yet known, or a performance issue

PES model configuration requests, including `Configure PES models` in a native `/side` or `/btw` chat, go directly to `pes:pes-setup`; do not activate engineering orchestration for them.

Select and load only the matching playbook and leaf skills on demand from `pes:pes-mode`—never bulk-load the entire skill library. On Codex, open `pes:pes-mode`'s `SKILL.md` whole in a shell call of its own with `max_output_tokens: 10000`, since a smaller budget cuts out its middle.

Keep simple questions, informational requests, and contained single-file/one-line edits lightweight: answer or edit directly and verify on the real artifact without loading `pes:pes-mode` or spawning unnecessary delegates.

Explicit skill invocations (`/pes:<skill>`, `$pes:<skill>`) override automatic routing. Natural-language opt-outs (such as "skip PES", "no PES", "without PES", or "just answer directly") disable PES routing as requested.

When the intent is already specific, such as TDD, a design sketch, how or why something works, an arena, or an adversarial review, still enter through `pes:pes-mode` and open that skill from the bundled path it names. The other pes skills run only from pes-mode or when the user types them.

This runs on T3: before each new delegation, reload the model sheet, `~/.config/pes/models.md` (`$XDG_CONFIG_HOME/pes/models.md` when that is set), or `pes-models.md` in this host's config directory when that file is missing. This chat runs the playbook itself. A step it says to delegate goes through `delegate_task` to that role's exact sheet entry (`max_active_workers: 1` serial by default, no automatic model or effort fallback, stop at `PR_READY`), and the reply lists which provider and model ran each step. Never change the model of an already-running worker. A `delegate_task` child is a leaf instead: it does the work itself, does not recursively activate `pes-mode` orchestration, and starts no subagent unless its brief explicitly names one.

When a task, or a step discovered mid-task, requires operating a live external service through a browser, load `pes:supervised-browser` and follow it before the first consequential action. Do not activate it for localhost development, isolated preview checks with synthetic data, public documentation, read-only research, or ordinary coding, terminal commands, builds, and tests.

User instructions (CLAUDE.md, AGENTS.md, GEMINI.md, direct requests) take precedence. Other session-start mandates, such as superpowers, still apply. Their skill checks run as before, and when a task meets the criteria above they route implementation through pes-mode.
</EXTREMELY_IMPORTANT>
