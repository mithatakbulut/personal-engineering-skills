# Local coding agent handoff

Copy this planning folder into a new clean `engineering-skills` Git repository under `docs/`. Treat this document as a working brief, not permission to install software globally, change existing repositories, spend unbounded resources or merge PRs. The owner wants a skill-first personal system, not another platform.

## First-session prompt

> Read docs/README.md, docs/plan.md, docs/upstream-research.md and the remaining design documents. Execute Phase 0 only. Inspect original pstack, mariusflorescu/pstack-t3, alternative ports as needed, tstack and the installed T3 Code orchestration tools. Pin actual source commits, examine licenses, dependencies, scripts, and skill collisions. Compare what already exists against our requirements. Use a disposable local repo and verify skill discovery, explicit role model/effort selection and sequential delegation with real native tools. Do not fabricate supported APIs or effective options. Do not globally install unreviewed skills, create a backend, or implement a custom orchestrator. Produce a decision record with source paths/SHAs, actual smoke-test evidence, capability gaps, the smallest recommended package and an implementation checklist for Phase 1. If a capability cannot be tested, mark it unavailable or unverified. Commit only the research and safe test artifacts; report what remains. Stop after Phase 0.

## Subsequent session pattern

For each approved phase, inspect current repo state and the latest decision records. Reuse upstream code where licensing permits; keep local overrides minimal. Implement one scoped change, add a regression check, execute the documented checks, review the diff, then update a short handoff. Do not assume an earlier agent's claimed pass is evidence. Ask for approval before global installation, credential changes or external mutations outside authorized test scope.

## Phase report template

```markdown
# Phase N handoff
- Goal and status: DONE / PARTIAL / BLOCKED
- Base and final commits:
- Upstream pins and verified source paths:
- Decisions and alternatives rejected:
- Changed files:
- Tests and actual exit codes:
- Evidence paths and limitations:
- Unverified capabilities / outstanding defects:
- Security or permission implications:
- Next smallest task:
```

## Initial decisions to record

1. Primary pstack port and selected pinned commit.
2. Complementary tstack skills, dependency closure, and no-merge safety.
3. Actual global/project skill locations for each supported harness.
4. Observed role routing and provider effort support.
5. Minimal profile/policy representation, no unnecessary duplicate config.
6. Actual single-worker semantics and observable event evidence.
7. One real project verification recipe, protected check policy and benchmark setup.

## Review checklist before writing new code

Can an upstream skill do this? Can a native T3 tool do it? Can the repository's architecture/test/CI solve it? Is a small script enough? What failure has actually been seen? Can a regression test demonstrate the fix? If none of these point to a need, leave the feature out. Document disagreements and unknowns rather than optimizing for a predetermined architecture.

## Local environment and safety

macOS first; use installed provider sign-ins rather than reading provider auth files. Do not copy OAuth/session secrets between devices or into logs. Review scripts before execution and use a temporary HOME/test checkout for installation tests. Do not modify existing projects or production GitHub settings without an explicit task. Keep Git commits focused and leave operator-owned merge decisions intact. Use plain Markdown docs and minimal scripts; avoid dependencies that do not solve a measured problem.
