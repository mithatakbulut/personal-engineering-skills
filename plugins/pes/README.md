# Personal Engineering Skills (PES)

PES adds a structured engineering workflow to AI coding agents: plan, implement, independently review, verify, and stop at a pull request that is ready for a human to merge.

Tell `pes-mode` your goal and it runs the workflow that fits: reproduce and root-cause a bug, sketch a design with `architect`, race candidates in `arena`, review a diff with `interrogate`, cut prose with `unslop`. It keeps code small, reports what it checked, and asks before changing a live service.

## What it contains

- Task playbooks for features, bug fixes, refactors, performance work, investigations, prototypes, migrations, and multi-PR delivery.
- Engineering skills, review skills, formal verification, PR evidence, and 25 one-rule engineering principles.
- A conditional product-validation gate that prototypes material product, UX, or user-flow uncertainty with mock data and waits for approval; clear and routine work keeps moving.
- An opt-in `/deliberate` skill that decides contested questions through blind multi-model reasoning, anonymous critique, and revision before implementation.
- A session-start hook that tells each chat T3 Code starts when to enter `pes-mode`, unless your model sheet turns it off.
- A model sheet that routes implementation, review, and worker roles to the provider and reasoning level you choose.
- Local scripts for watching pull requests, checking plans, auditing worktrees, and publishing PR evidence through GitHub's attachment store.
- A supervised browser policy that loads automatically when a task needs a live external service and asks before consequential changes, even under Full access.
- Defaults for serial delegation, configured model and effort, and delivery at `PR_READY` without merging.

## Data handling

PES has no server and no telemetry. Anything its skills ask your agent to read, including session transcripts, goes to your model provider. Scripts run locally, and PR tools use your GitHub CLI login. The model sheet contains provider and model names, never credentials.

## Links

- [Install and setup](https://github.com/mithatakbulut/personal-engineering-skills#readme)
- [Documentation](https://github.com/mithatakbulut/personal-engineering-skills/tree/main/docs)
- [Issues and support](https://github.com/mithatakbulut/personal-engineering-skills/issues)

## License

See the [third-party notices](THIRD_PARTY_NOTICES.md) for the original authors, component licenses, and pinned revisions. The MIT license texts are included with this plugin.

- [pstack and t3-pstack](LICENSE)
- [cursor-team-kit](LICENSE-cursor-team-kit)
- [thermos](LICENSE-thermos)
- [tstack](LICENSE-tstack)

PES reports planned implementation progress at meaningful checkpoints using the native task list and a deterministic reporting helper. See [live progress](skills/pes-mode/scripts/live-progress/README.md) for verification requirements, recovery, and runtime limits.
