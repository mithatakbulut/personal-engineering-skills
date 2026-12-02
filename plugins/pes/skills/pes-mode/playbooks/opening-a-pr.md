### Opening a PR

Invoked at the end of every other playbook.

Work from a git worktree off trunk, and keep unrelated work out of it. Rebase into small, landable commits. Run `/deslop` over the diff before commit. Before you commit, open a PR, or deploy from a worktree, stop every live agent that holds it with `task_cancel`, which also stops the tasks it delegated, and confirm each stop with `task_status`. A delegate's children do not inherit its brief, so a read-only instruction never reaches them. Then run `git status` and read the tree you are about to ship.

Title: `type(scope): subject`, naming a real symbol when one carries the change. Body: a one-minute briefing under 40 lines with these `##` headings in order, dropping empty ones: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about), `## Blast Radius`, `## Visual Evidence` or `## Evidence` when applicable, `## Verification`.

Before opening or updating the PR, run the **PR visual evidence** skill (`../pr-visual-evidence/SKILL.md`) when the change has a user-visible, CLI, API, or performance surface. Put its `## Visual Evidence` or `## Evidence` section before `## Verification`, publish through GitHub's native attachment support, and confirm the body contains real attachment URLs. Skip media for a change with no visual surface and keep the regression results in Verification. Never claim an upload that did not land.

Stack follow-ups by base branch. Open PRs ready, through the run's PR tool with `draft: false`. Without one, use `gh pr create` without `--draft`, or `origin pr create --status open` when Origin's CLI resolves the repository. Opening a PR does not start a babysit.
