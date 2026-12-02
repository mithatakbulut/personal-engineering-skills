---
name: fix-merge-conflicts
description: Resolve merge, rebase, or cherry-pick conflicts by preserving both sides' intended behavior, then verify the result. Use when Git stops with conflicts.
---

# Fix merge conflicts

Resolve the intent, not just the markers. A clean tree that compiles is not a resolution.

## Trigger

A merge, rebase, or cherry-pick stopped with conflicts, or `git status` reports unmerged paths.

## Establish the three sides

The Git index stages are the authoritative conflict versions. Read them before editing:

```sh
git show :1:<path>   # base
git show :2:<path>   # ours
git show :3:<path>   # theirs
```

| Stage | Meaning | Merge | Rebase | Cherry-pick |
| --- | --- | --- | --- | --- |
| `:1:` | conflict base | common ancestor | base of the replayed commit | parent of the picked commit |
| `:2:` | ours | `HEAD` | upstream being rebased onto | `HEAD` |
| `:3:` | theirs | `MERGE_HEAD` | commit being replayed | `CHERRY_PICK_HEAD` |

Do not use `git merge-base` as the conflict base. It returns the branch fork point, which need not match the stage 1 content during rebase or cherry-pick. Use `git show :1:<path>` as the base and `:2:`/`:3:` as ours/theirs. During a rebase, `ours` is the upstream branch and `theirs` is your branch's commit. `git checkout --ours/--theirs` follows the same mapping; use it only after reading both versions. `git log --merge --left-right -p -- <path>` or the operation's HEAD refs show the commits that produced the conflict.

A missing stage is evidence, not an error to paper over. Add/add has no stage 1. Modify/delete has only the surviving side in stage 2 or 3. Delete/delete has neither. Read `git status --short` and the existing stages, then inspect the commit on the side that removed the file. Decide whether the deletion was intentional or should be reverted, and record the decision. Never invent a missing version or substitute a merge base.

Before editing, save every existing stage to a temporary file with a unique name per path so you can compare the resolution against it later. Record which stages were missing:

```sh
git show :1:<path> > /tmp/pes-conflict-base-<name>
git show :2:<path> > /tmp/pes-conflict-ours-<name>
git show :3:<path> > /tmp/pes-conflict-theirs-<name>
```

For each file, read the whole hunk with surrounding code. Then read the saved base, ours, and theirs versions.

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

1. Stage only the resolved paths, then confirm the index has no unmerged stages:

   ```sh
   git add <resolved-paths>
   git rm <deleted-paths>
   git ls-files -u
   git status --short
   ```

   Use `git rm` when the resolution keeps a deletion. `git ls-files -u` must be empty. If it still lists stages, resolve the remaining path instead of continuing.

2. Check the staged diff and compare it with the saved conflict stages:

   ```sh
   git diff --cached --check
   git diff --cached -- <path>
   git diff --no-index -- /tmp/pes-conflict-base-<name> <path>
   git diff --no-index -- /tmp/pes-conflict-ours-<name> <path>
   git diff --no-index -- /tmp/pes-conflict-theirs-<name> <path>
   ```

   `git diff --no-index` returns 1 when the files differ. Read the diff rather than treating that as a failed check. Confirm each side's intended change is present or intentionally superseded. For a missing stage, compare against the surviving side and the deletion decision. This catches a change that the merge silently dropped.

3. Run the project's existing checks on the staged tree, scaled to the conflict. For a simple conflict, run the nearest targeted check. For a complex one, run the build, type-check, lint, and affected tests. Use the documented command (`make verify`, CI's command, or the repo's scripts) before inventing anything. Use targeted tests first; broaden only when shared behavior changed.

4. **Prove the affected behavior from both branches** for a complex conflict. Run the tests that encode each side's intent. If no test covers one side, exercise it directly through the CLI, API, or UI and report what you ran. A compile or type-check alone is not behavioral verification.

5. Continue the authorized operation only after the staged tree passes:

   ```sh
   git merge --continue      # or: git rebase --continue / git cherry-pick --continue
   ```

   For a multi-commit rebase, continue through each conflict and run the final checks on the final head. Do not claim each intermediate commit passed.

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
