# Personal Engineering Skills (PES)

PES is a derivative distribution for T3 Code, maintained by PES Maintainers. It builds on Lauren Tan's [pstack](https://github.com/cursor/plugins/tree/main/pstack), Christian Bager Bach Houmann's [t3-pstack](https://github.com/chhoumann/t3-pstack) port, and selected PR skills from [tstack](https://github.com/t3dotgg/tstack).

Tell `pes-mode` your goal and it runs the workflow that fits: reproduce and root-cause a bug, sketch a design with `architect`, race candidates in `arena`, review a diff with `interrogate`, cut prose with `unslop`. It keeps code concise, simple, and verified, and it reports what it checked.

## What it contains

- Engineering skills from `pstack`, `t3-pstack`, `cursor-team-kit`, and `thermos`, plus `file-pr`, `leaving-pr-comments`, and `babysit-pr` from `tstack`. Each appears as `/pes:<name>` in Claude Code.
- Agents: `pes-agent`, `comment-sicko`, and the two thermo-nuclear reviewers, each read by path in a `delegate_task` brief.
- A session-start hook that tells each chat T3 Code starts when to enter `pes-mode`, unless your model sheet turns it off.
- Local scripts for watching pull requests, checking plans, auditing worktrees, and publishing PR evidence through GitHub's native attachment store.
- A PR evidence workflow (`pr-visual-evidence`) that captures real before/after screenshots, short recordings, terminal or API output, and benchmark results without committing media to the repository.
- A supervised browser policy (`supervised-browser`) that loads automatically when a task needs a live external service and asks before consequential changes, even under Full access.
- PES policy defaults for serial delegation, configured model and effort, and PR delivery at `PR_READY`.

## Data handling

PES has no server or telemetry. Anything its skills ask your agent to read, including session transcripts, goes to your model provider. Scripts run locally, and PR tools use your GitHub CLI login.

## Links

- [Install and setup](https://github.com/mithatakbulut/personal-engineering-skills#readme)
- [Issues and support](https://github.com/mithatakbulut/personal-engineering-skills/issues)

## License

See the [third-party notices](THIRD_PARTY_NOTICES.md) for the original authors, component licenses, and pinned revisions. The MIT license texts are included with this plugin.

- [pstack and t3-pstack](LICENSE)
- [cursor-team-kit](LICENSE-cursor-team-kit)
- [thermos](LICENSE-thermos)
- [tstack](LICENSE-tstack)

PES reports planned implementation progress at meaningful checkpoints using the native task list and a deterministic reporting helper. See [live progress](skills/pes-mode/scripts/live-progress/README.md) for verification requirements, recovery, and runtime limits.
