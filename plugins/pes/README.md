# pes

Lauren Tan's [pes](https://github.com/cursor/plugins/tree/main/pes) for T3 Code: rigorous agent workflows whose subagents, panels, schedules, and PR watches dispatch through T3's orchestration, so a panel can mix Claude, GPT, and Grok.

Tell `pes-mode` your goal and it runs the workflow that fits: reproduce and root-cause a bug, sketch a design with `architect`, race candidates in `arena`, review a diff with `interrogate`, cut prose with `unslop`. It keeps code concise, simple, and verified, and it reports what it checked.

## What it contains

- Skills: upstream's skill text, with its Cursor mechanics rewritten for T3. Each appears as `/pes:<name>`.
- Agents: `pes-agent`, `comment-sicko`, and the two thermo-nuclear reviewers, each read by path in a `delegate_task` brief.
- A session-start hook that tells each chat T3 Code starts when to enter `pes-mode`, unless your model sheet turns it off.
- Local scripts for watching pull requests, checking plans, and auditing worktrees.

## Data handling

pes has no server or telemetry. Anything its skills ask your agent to read, including session transcripts, goes to your model provider. Scripts run locally, and PR tools use your GitHub CLI login.

## Links

- [Install and setup](https://github.com/mithatakbulut/personal-engineering-skills#readme)
- [Issues and support](https://github.com/mithatakbulut/personal-engineering-skills/issues)
- [Security policy](https://github.com/mithatakbulut/personal-engineering-skills/blob/main/SECURITY.md)

## License

MIT. Original pes © 2026 Lauren Tan; imported cursor-team-kit and thermos skills © 2026 Cursor; T3 modifications © 2026 PES Maintainers (derived from Christian Bager Bach Houmann's pes). See [NOTICE.md](https://github.com/mithatakbulut/personal-engineering-skills/blob/main/NOTICE.md).
