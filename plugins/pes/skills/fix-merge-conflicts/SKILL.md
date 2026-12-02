---
name: fix-merge-conflicts
description: Resolve merge, rebase, or cherry-pick conflicts by preserving both sides' intended behavior, then verify the result. Use when Git stops with conflicts.
---

# Fix merge conflicts

Resolve the intent, not just the markers. A clean tree that compiles is not a resolution.

## Trigger

A merge, rebase, or cherry-pick stopped with conflicts, or `git status` reports unmerged paths.

## Establish the three sides

Map the operation before opening a conflict. Git's `ours` and `theirs` swap meaning during a rebase.

| Operation | `ours` (stage 2) | `theirs` (stage 3) | Base |
| --- | --- | --- | --- |
| Merge | `HEAD` | `MERGE_HEAD` | `git merge-base HEAD MERGE_HEAD` |
| Cherry-pick | `HEAD` | `CHERRY_PICK_HEAD` | `git merge-base HEAD CHERRY_PICK_HEAD` |
| Rebase | upstream being rebased onto | commit being replayed | `git merge-base HEAD REBASE_HEAD` |

During a rebase, `ours` is the upstream branch and `theirs` is your branch's commit. Confirm with `git show :2:<path>` and `git show :3:<path>`, never by label alone. `git checkout --ours/--theirs` follows the same mapping; use it only after reading both versions. If `REBASE_HEAD` is not set, use the commit named in the rebase status. `git log --merge --left-right -p -- <path>` (or `git log <base>..<ours>` and `<base>..<theirs>`) shows the commits that produced the conflict.

For each file, read the whole hunk with surrounding code. Then read the base, ours, and theirs versions:

```sh
git diff <base> <ours> -- <path>
git diff <base> <theirs> -- <path>
```

## Resolve

- State each side's intent in one sentence: what changed and why. Use the diff, commit message, tests, and call sites.
- Preserve both sides' intended behavior whenever compatible. Combine the changes instead of picking a winner.
- Choose one side only when the evidence shows the other was superseded, wrong, or deliberately removed. Record the reason.
- Never take `ours` or `theirs` wholesale, and never choose a side because it compiles.
- Keep the resolution minimal. No refactors, renames, formatting churn, or unrelated cleanup.
- Treat lockfiles and generated artifacts as output. Resolve the manifest or source, then run the project's canonical generator or package-manager command. Never hand-pick hunks. If the tool is unavailable, leave the path unmerged and report it.
- Check the direct blast radius Git did not mark: callers, interfaces, types, schemas, configuration keys, migrations, and tests. Search references to changed symbols; a clean merge can still break a caller. Stop at the changed surface, not a repository-wide audit.
- Never delete or weaken a test to make the conflict pass.
- Resolve in the current thread. Do not fan out or start workers for a routine conflict.
- If the same conflict returns after a resolution, stop and report instead of retrying blindly.

## Proportional effort

- **Simple:** one hunk or file, no shared behavior. Resolve directly and run the nearest targeted check.
- **Complex:** shared interfaces, multiple files, generated output, or changed behavior. Do the full three-way analysis and run the affected tests plus the operation's final checks.
- **Ambiguous:** the evidence does not establish either intent or a safe combination. Stop with the exact file and hunk, both candidate behaviors, and what evidence would decide. Do not discard functionality to make the conflict disappear.

## Verify

1. Remove every marker and unmerged path:

   ```sh
   git diff --check
   git diff --cached --check
   git ls-files -u
   git status --short
   ```

   `git ls-files -u` must be empty. Both `--check` commands must report no leftover conflict markers.

2. Review the resolved diff against both sides before you finish:

   ```sh
   git diff <base> <ours> -- <path>
   git diff <base> <theirs> -- <path>
   git diff <base> -- <path>
   ```

   Confirm each side's intended change is present or intentionally superseded. This catches a change that the merge silently dropped.

3. Run the project's existing checks on the resolved tree, scaled to the conflict. For a simple conflict, run the nearest targeted check. For a complex one, run the build, type-check, lint, and affected tests. Use the documented command (`make verify`, CI's command, or the repo's scripts) before inventing anything. Use targeted tests first; broaden only when shared behavior changed.

4. **Prove the affected behavior from both branches** for a complex conflict. Run the tests that encode each side's intent. If no test covers one side, exercise it directly through the CLI, API, or UI and report what you ran. A compile or type-check alone is not behavioral verification.

5. Complete the operation, then run the final checks on the result:

   ```sh
   git add <resolved-paths>
   git merge --continue      # or: git rebase --continue / git cherry-pick --continue
   ```

   In a multi-commit rebase, verify the final head. Do not claim each intermediate commit passed.

6. Do not push, force-push, merge, or run destructive Git commands without explicit authorization. A rebase of a pushed branch needs explicit force-push approval; use `--force-with-lease` only then, and follow repository policy.

## Report

Return a short report:

- Operation and branch
- Files resolved
- Important decisions, including any side intentionally superseded and why
- Behavior preserved from each branch
- Verification commands and results
- Status: `RESOLVED_VERIFIED`, `RESOLVED_UNVERIFIED` (name the check that could not run), or `BLOCKED` (ambiguous or failed verification)
- Remaining uncertainties or blockers

Never report `RESOLVED_VERIFIED` when a required check failed, was skipped, or could not run. Say what is unverified instead.
