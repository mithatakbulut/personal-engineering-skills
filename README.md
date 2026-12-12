# Personal Engineering Skills (PES)

**Structured engineering workflows for AI coding agents.** PES helps an agent plan a change, implement it, review it independently, verify it against real behavior, and stop at a pull request that is ready for you to merge.

The expensive failures are skipped planning, self-approved reviews, and a green build presented as proof. PES makes each step explicit and inspectable.

## Why PES exists

PES gives the agent a task-specific process, a reviewer that did not write the code, and evidence from the running artifact. Defaults favor small changes and one active worker.

## What you get

- **Task-specific playbooks.** Bug fixes, features, refactors, performance work, investigations, prototypes, migrations, and multi-PR plans each get their own steps.
- **Model routing by role.** Pick a provider, model, and reasoning level for implementation, review, and worker roles.
- **Independent review.** A reviewer that did not write the code inspects the diff in fresh context and tries to break it.
- **Evidence-based verification.** A change is done when the real app, API, CLI, or benchmark says so.
- **Visual evidence for UI changes.** Real before/after screenshots or recordings go to the pull request without committing media.
- **Live progress.** Long runs publish a compact status block from the authoritative plan.
- **Controlled autonomy.** Work proceeds without constant approval, with pauses for deploys, destructive actions, and merges.
- **Validation before building when direction is uncertain.** Material product or UX uncertainty gets a throwaway prototype and an explicit approval gate. Clear and routine work proceeds without one.
- **Deliberation before committing.** Opt-in `/deliberate` runs blind independent reasoning, anonymous cross-critique, and rebuttal across models, then synthesizes an evidence-weighted decision record. Routine work never pays for it.
- **Your merge decision.** PES stops at `PR_READY` by default. It does not merge, enable auto-merge, or push to the default branch.
- **Optional adaptive routing.** Off by default. When enabled, one bounded escalation per task or PR to a target you configured.
- **Supervised browser actions.** PES prepares a live-service action and asks before the consequential write.

## How a task runs

```text
Task → Plan → Implement → Review → Verify → PR ready
```

The workflow adapts. A one-line fix may go straight to a targeted check. An authentication change gets a plan, independent review, and behavioral verification.

## Quick start

Requires Node 20 or later and [T3 Code](https://github.com/pingdotgg/t3code).

```sh
npx -y github:mithatakbulut/personal-engineering-skills install
npx -y github:mithatakbulut/personal-engineering-skills doctor
```

From a checkout, run `node tools/install.mjs install`. The installer updates each discovered Claude Code, Codex, Antigravity, and Kiro home, and never reads provider credentials.

Configure models with `/pes-setup` (Claude Code `/pes:pes-setup`, Codex `$pes:pes-setup`). Then start a task. In a T3 session with the session hook, you can also describe the task without naming a skill; PES activates when the work warrants it.

- Claude Code: `/pes:pes-mode fix the flaky checkout test`
- Codex: `$pes:pes-mode fix the flaky checkout test`
- Antigravity or Kiro: `/pes-mode fix the flaky checkout test`
- OpenCode: pass the absolute path to `skills/pes-mode/SKILL.md` in the brief. PES does not auto-activate there.

Other prompts that work: `Plan this migration before touching code`, `Review this diff and try to break it`, `Why did this test start failing?`.

## Supported hosts and limits

PES installs into Claude Code, Codex, Antigravity, and Kiro, and activates automatically only inside T3 Code sessions. OpenCode works through explicit skill paths. Windows hooks require PowerShell 5.1 or later.

The policies are instructions to the agent, not a security sandbox. Serial execution, read-only review, approval gates, and no-merge delivery depend on the host and model following them. Branch protection and provider permissions remain the enforcement layer.

## Documentation

[Getting started](docs/getting-started.md) · [Workflows](docs/workflows.md) · [Skills and playbooks](docs/skills.md) · [Configuration](docs/configuration.md) · [Host compatibility](docs/capability-matrix.md) · [Architecture](docs/architecture.md) · [Troubleshooting](docs/troubleshooting.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

Project site: [mithatakbulut.com/pes](https://mithatakbulut.com/pes).

## License and credits

PES is MIT-licensed. It builds on Lauren Tan's [pstack](https://github.com/cursor/plugins/tree/main/pstack), Christian Bager Bach Houmann's [t3-pstack](https://github.com/chhoumann/t3-pstack), Cursor's [cursor-team-kit](https://github.com/cursor/plugins/tree/main/cursor-team-kit) and [thermos](https://github.com/cursor/plugins/tree/main/thermos), and selected skills from [tstack](https://github.com/t3dotgg/tstack). Pinned revisions, copyright notices, and license texts are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
