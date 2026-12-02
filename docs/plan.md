# Implementation plan — Personal Engineering Skills

Status: proposed, not implemented. Read README.md and upstream-research.md before coding.

## Objective

From a T3 Code session in any onboarded repository, provide a GitHub issue or natural-language task and get a reviewable PR with evidence of the requested behavior, using appropriately selected agent models and a minimal amount of custom code. Maintain quality without adding unnecessary layers. The system should also handle ordinary short interactive work without forcing every task into a large pipeline.

## MVP / non-goals

MVP: one pinned pstack T3 port; selected tstack PR skills; a thin personal policy/config overlay; per-project verification; global installation on macOS; issue-to-PR pilot; basic run records; independent skill benchmark. Start with one provider capable of acting as coordinator and at least one verified child provider, then expand. Prefer existing configuration formats and scripts.

Not MVP: custom agent runtime or provider gateway, model training, daemon, custom T3 UI, web dashboard, database, always-on queue, autonomous merge, mass issue processing, elaborate permission engine, universal application bootstrap, or numerical quality predictions without measured data. Do not replace reliable GitHub controls with a prompt. Do not claim exactly-once guarantees or isolation from a skill alone.

## P0 — Discover before building

1. Record OS, T3 build/version, available provider versions and authenticated capabilities (without secrets). Clone original pstack, T3 ports and tstack into a temporary research checkout; record commit SHA and licenses. Review dependency paths, tool assumptions, hidden scripts and install behavior. See upstream-research.md.
2. Inventory skills by name, invocation syntax and dependencies; identify collisions and the authoritative master entrypoint. Verify local skill discovery for the coordinator and workers; include OpenCode/Antigravity only after real smoke tests if needed.
3. Test a no-op child delegation with explicit provider/model/options, wait, timeout/status/cancel and a second independent child. Observe actual model and effort where exposed. Identify unsupported features rather than inventing them.
4. Choose one port, one primary workflow, and the minimum complementary tstack skills. Write a short decision record (selected SHAs, rationale, unsupported capabilities, alternatives rejected). Do not build the rest before this record.

Exit: evidence of skill load and real serial delegation, a baseline issue task run or explicit blocker, license review, and chosen pinned sources. If port incompatibility cannot be solved with a tiny patch, try the next candidate before building infrastructure.

## P1 — Versioned global package

Create a clean Git repository with source pins, custom overlays, example config, install/update/doctor scripts only as needed, docs and tests. Reuse existing installation tools where they safely support pinned versions. Keep provider bindings local and secrets outside the repo. Test in temporary HOME first. Ensure installation is explicit, idempotent, reversible and refuses unmanaged collisions. See architecture.md.

Exit: install dry-run and repeat install succeed; unmanaged skill remains unchanged; rollback restores previous release; a new T3 session can load primary skill and one custom skill; two test projects can use shared global config without leakage. No background process required.

## P2 — Agent profiles and minimal workflow

Use the selected port's setup/config mechanism rather than an invented second router. Configure coordinator, planner (optional), implementer, reviewer and verifier; tester optional for critical work. Require explicit observed capability support. Add serial dispatch policy and bounded retries. Write only a thin `issue-to-pr` wrapper if existing upstream workflow cannot stop at the required verified PR. Select task risk and workflow route; avoid automatic large review panels for trivial tasks. See agent-profiles.md and issue-to-pr.md.

Exit: one simple issue and one moderately complex issue produce reviewable PRs in a disposable GitHub repo or local simulation; trace demonstrates requested role bindings, one active child worker, no duplicate work after timeout, real checks and correct PR head identity. No auto-merge. Report any unavailable effective effort metadata honestly.

## P3 — Project onboarding and verification

Use upstream create/maintain-verification skills first. Onboard one real test project; capture run/test commands, fixtures, critical flows and verification prerequisites. Keep AGENTS.md small; project-specific knowledge stays in project. Add acceptance-criteria/evidence templates only if absent upstream. Prefer existing check scripts, tests and protected CI. Add one small check script only if a reproducible problem justifies it. See custom-skills.md.

Exit: correct candidate passes required behavioral checks; known-bad fixture fails; a new commit invalidates stale evidence; missing evidence yields an explicit not-verified outcome; reviewer is a separate session and does not write implementation files. If read-only is only a convention, state that.

## P4 — Independent evaluation

Start with one Authentication App; establish reference patches and hidden tests before candidate runs. Compare vanilla T3, chosen upstream skill package, then the package plus our overlay (optional tstack contribution ablation). Use sequential runs, same model/effort profiles for comparable roles, identical task inputs, starting snapshots, tools, budgets and isolated environments. Record actual invocation and model evidence. No ranking claim from a single small pilot. See benchmark.md.

Exit: deterministic scorer catches known-bad and accepts known-good patches; one full pilot completed or documented incomplete; per-run trace, costs, time, artifact hashes and metric denominators recorded; no hidden-test leakage; review findings and false blocks inspectable.

## P5 — Daily usage and incremental improvement

Apply to a limited set of actual personal projects. Collect observations in a simple Markdown or JSONL journal. For each recurring failure, use upstream correction/reflection first, choose the smallest fix in code/tests/config/skill, and rerun targeted held-out cases. Upstream general fixes when useful. Version every release; do not update in the middle of a benchmark.

Exit: at least three real completed workflows with actionable observations (including failures); each custom addition has a specific problem, before/after evidence and maintenance owner. Remove additions that do not help.

## Definition of done for any phase

- Implementation and tests are committed; lint/check commands run; failures are not hidden.
- Updated README and change/decision log include exact commands and versions.
- New feature has a real observed need, a minimal implementation, a regression check, and a rollback path.
- No raw secrets, provider tokens, user auth files or private transcript content are committed.
- The phase report lists changed files, actual commands and exit codes, evidence locations, unresolved limitations and next recommended step. Mark NOT VERIFIED where execution is unavailable.

## Scope-control rules

If an existing skill or harness can do the job, adopt it; if a repository test can prevent a class of failures, prefer it over another instruction; if a 20-line script solves a measured gap, do not build a service. Timebox exploratory patches; delete experiments that do not produce value. A good outcome may be simply a pinned upstream pack and a few local preferences.
