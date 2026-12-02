# Personal Engineering Skills

**Planning and local-agent handoff · 2026-12-02 · Draft v0.1**

A personal, globally installed, Git-versioned engineering skill distribution for T3 Code. Build on existing engineering playbooks and native delegation rather than creating another agent platform. The target is reliable issue-to-PR delivery with minimal maintenance, not maximum automation for its own sake.

## Start here

| Document | Purpose |
|---|---|
| [plan.md](plan.md) | Implementation phases, dependencies, scope, exit criteria |
| [upstream-research.md](upstream-research.md) | Pstack, its T3 ports, tstack, T3 native capability reuse and selection procedure |
| [architecture.md](architecture.md) | Global vs. project-local layout, installation, updates, authority boundaries |
| [agent-profiles.md](agent-profiles.md) | Model/effort routing, capabilities, serial execution, handoff and fallback rules |
| [issue-to-pr.md](issue-to-pr.md) | Practical workflow, review, evidence, PR lifecycle |
| [custom-skills.md](custom-skills.md) | Proposed additions, priorities and explicit build/no-build tests |
| [benchmark.md](benchmark.md) | Authentication App pilot and ongoing skill evaluations |
| [agent-handoff.md](agent-handoff.md) | Ready-to-use local coding-agent brief and implementation checkpoints |
| [ci.md](ci.md) | Change-aware CI suites, fail-closed merge gate, local verification, and push guidance |
| [ci-cost-report.md](ci-cost-report.md) | Measured CI baseline, optimized execution paths, and projected savings |

Read this README, plan and upstream research first. The remaining documents are design constraints, not claims that the software already exists. Local implementation must verify the installed T3 version, skill loading and provider options before committing to a particular port or config format.

## Decisions already made

- Personal tool first; one Git repository (working name `engineering-skills`). Global installation across projects and Macs.
- Native T3 Code orchestration, sessions and UI; existing provider harnesses; no new daemon, backend, desktop UI, state machine, database or scheduler in MVP.
- Select one pstack port as the primary methodology; borrow only complementary tstack skills. No simultaneous competing master workflows.
- Keep upstream code and local extensions distinguishable. Use pinned revisions and preserve license notices. Do not download and execute unreviewed installers.
- Roles, models and effort configurable; one active worker at a time in benchmark and default issue workflow. No silent fallback.
- Explicit command starts an issue-to-PR run. Default stops at a ready PR, not merge. Repository-native checks and project-local behavior tests are preferred to custom infrastructure.
- Measure quality, false deliveries, blocked work, costs, elapsed time and actual interventions. Expand only after observed problems.

## First local action

Create a clean repository, copy these files under `docs/`, inspect upstream sources at pinned commits and run Phase 0 only. See `agent-handoff.md` for the exact brief. Do not install globally until a sandbox-project smoke test and a dry-run install succeed.

The linked upstream materials were consulted on 2026-12-02; the available README/docs snapshots have different crawl dates. No live local T3 installation, actual provider catalog or execution trace was available during planning. All proposed interfaces must be validated locally.
