# CI

PES uses one change-aware GitHub Actions workflow: `.github/workflows/ci.yml`. Core verification runs on every pull request. Expensive platform, upstream, statechart, and watch-PR suites run only when the changed paths can affect them. Unknown paths and changes to CI or shared critical components run the complete matrix.

The merge gate is the **`CI required`** check. Require that check in branch protection, not the individual jobs. It passes only when change detection succeeded and every job selected for the current revision succeeded. Intentionally skipped jobs are accepted only when they were not required; failed, cancelled, missing, or unexpectedly skipped required jobs fail the gate.

## Suites

| Job | Runner | When it runs | What it proves |
| --- | --- | --- | --- |
| `Change detection` | Ubuntu | Every event | Deterministic suite selection. Fails closed on malformed diffs or unclassified paths. |
| `Core verification` | Ubuntu, Node 20 and 22 | Every non-draft PR; every `main` push, dispatch, and merge queue | Distribution validation, licences and attribution, hardening, backup, installers, hooks, save-sheet, live progress, PR visual evidence, and the CI selection/gate tests. Node 22 is added for code changes. |
| `Upstream regeneration` | Ubuntu | Managed distribution, pins, fixtures, or upstream tooling change; full CI | Fetches the pinned upstream commits, regenerates twice, validates the output, and diffs it against the committed tree. |
| `Statechart suite` | Ubuntu, Node 22 | Statechart changes; full CI | The statechart maintainer suite, including its subprocess and CLI integration tests. |
| `watch-pr Bun suite` | Ubuntu, Bun 1.4.5 | watch-PR scripts, package, or lock changes; full CI | The Bun policy and CLI suite. |
| `Core verification (macOS)` | macOS, Node 20 | Installer, backup, POSIX hook, or sheet changes; full CI | Platform filesystem, installer, and sheet compatibility. |
| `Windows hook compatibility` | Windows, Node 20 | Installer, Windows hook, or Windows test changes; full CI | PowerShell adapter parity and Windows manifests. |
| `CI required` | Ubuntu | Always (`if: always()`) | The single required merge-gate check. |

## Runner utilization

- The always-run core checks share one checkout and one Node setup per version. The Node 20 and 22 jobs are the only matrix legs; macOS and Windows are separate because they run on different operating systems.
- Short targeted suites stay separate jobs so `CI required` can distinguish an intentionally skipped suite from a selected suite that failed, was cancelled, or never started. Merging them into the core job would save one rounding minute but hide that distinction.
- No dependency cache is configured. Measured installs are about 1 s for the watch-PR frozen lockfile and 1 s for the statechart dev dependency; cache setup and invalidation would cost more than they save.
- The macOS job runs distribution validation and the platform-sensitive hardening suite, not the platform-independent evidence and save-sheet tests, which still run on Linux on both Node versions.
- The statechart suite is the critical path (~181 s). It is targeted rather than split: splitting it across runners adds billing rounding and duplicate setup without reducing the total test work.

## Path mapping

The selector lives in `tools/ci/changes.mjs`. It maps repository paths, not assumed directories, to suites:

| Change | Selected beyond core |
| --- | --- |
| `docs/**`, `*.md`, `LICENSE*`, `config/**`, `.gitignore` | Nothing |
| `plugins/pes/**` (managed) | Upstream |
| `plugins/pes/skills/statechart/**` | Upstream, statechart |
| `tests/statechart/**` | Statechart |
| `plugins/pes/skills/pes-mode/scripts/watch-pr/**` and the watch-PR package/lock | Upstream, watch-PR |
| `plugins/pes/skills/pr-visual-evidence/**` and other `PRESERVED_FILES` | Nothing; upstream cannot drift on PES-owned files |
| `tools/install/**`, `tools/install.mjs` | Upstream, macOS, Windows |
| `plugins/pes/hooks/session-start.sh`, `hooks.json` | Upstream, macOS |
| `plugins/pes/hooks/session-start.ps1` | Upstream, Windows |
| `plugins/pes/hooks/session-start-context.md` | Upstream, macOS, Windows |
| `plugins/pes/hooks/codex-hooks.json` | Upstream, macOS, Windows |
| `plugins/pes/skills/pes-setup/scripts/**` | macOS |
| `tools/test-windows.ps1` | Windows |
| `tools/plugin.mjs`, `tools/frozen-hooks.json` | Upstream, macOS, Windows |
| `tools/backup.mjs` | macOS |
| `.claude-plugin/marketplace.json`, `plugins/pes/.*-plugin/plugin.json` | Upstream, Windows |
| `tools/fixtures/**`, `vendor/**`, `.agents/plugins/marketplace.json` | Upstream |
| `.github/**`, `tools/ci/**`, `tools/validate-pes.mjs`, `tools/test-hardening.mjs`, `tools/sync-upstream.mjs`, `tools/verify-upstream.mjs`, `upstream.lock.yaml`, `VERSION`, `package.json` | Full matrix |
| Anything else | Full matrix |

Renames and deletions count both the old and new paths, so deleting or moving a test still selects the suite it used to exercise.

The platform rows include the direct inputs of their tests: `tools/plugin.mjs` and `tools/frozen-hooks.json` are installer and hook-trust dependencies, and `session-start-context.md` is the hook output that both adapters compare. The Windows row also covers the manifests that `tools/test-windows.ps1` parses. Preserved files are excluded from upstream selection even when their path is otherwise managed.

Node 22 is added to the core matrix for code and configuration changes (`.mjs`, `.js`, `.ts`, `.json`, `.yaml`, lockfiles). Prose, images, and generated fixtures stay on Node 20; platform suites cover shell and PowerShell changes.

## Full CI

The complete matrix runs on `main` pushes, `workflow_dispatch`, `merge_group`, and any change to `.github/**`, `tools/ci/**`, `tools/validate-pes.mjs`, `tools/test-hardening.mjs`, `tools/sync-upstream.mjs`, `tools/verify-upstream.mjs`, `upstream.lock.yaml`, `VERSION`, or root package metadata. Unknown paths also run it.

For a release, prefer the full run already produced by the `main` push. If you need a fresh run, dispatch the workflow explicitly (`gh workflow run ci.yml --ref main`) rather than pushing an empty commit or duplicating the main run on every tag.

## Fail-closed rules

- Unknown paths select the full matrix and are named in the change-detection log.
- An empty change set, a non-PR event, or an invalid event selects the full matrix.
- A malformed git diff, a missing base/head commit, or a missing required job fails the job and therefore `CI required`.
- The gate refuses an empty required-job list, a missing core job, an unknown job, and a full-mode selection that omits a suite.
- A draft PR skips change detection and the expensive jobs; only the gate runs, and it fails with an explicit "draft" message until the PR is marked ready for review. This prevents a draft run from ever reporting success while keeping draft pushes to one billable job.
- A required job that is skipped, cancelled, failed, or missing fails the gate. An optional job that runs and fails also fails the gate.

## Pushes, drafts, and retries

- Keep pushes meaningful. Run the documented local checks first; batch related edits into one push; let the per-PR concurrency group cancel the superseded run instead of starting several in a row.
- Draft PRs are for early feedback. Push to a draft when you want the selection and fast checks, then mark ready for review to run the required suites.
- Use **Re-run failed jobs** in the Actions UI for a failed job. Do not restart a matrix whose other jobs passed; the gate will re-evaluate.
- The concurrency group is per PR. A newer push cancels the older run. A cancelled run's check cannot satisfy the newer revision.

## Running the same checks locally

```sh
node tools/ci/changes.mjs --event pull_request --files docs/ci.md
node --test tools/ci/changes.test.mjs tools/ci/gate.test.mjs

node tools/validate-pes.mjs
node --test tools/test-hardening.mjs
node --test plugins/pes/skills/pes-setup/scripts/save-sheet.test.mjs
node --test plugins/pes/skills/pes-mode/scripts/live-progress/progress.test.mjs
node --test plugins/pes/skills/pr-visual-evidence/scripts/evidence.test.mjs

node tools/verify-upstream.mjs

npm ci --prefix tests/statechart --ignore-scripts --no-audit --no-fund
node --disable-warning=ExperimentalWarning --test tests/statechart/*.test.ts

cd plugins/pes/skills/pes-mode/scripts
bun install --frozen-lockfile
bun test watch-pr
cd -

pwsh ./tools/test-windows.ps1   # Windows only
```

For a local projection from the current branch, use the same git diff parser as CI:

```sh
node tools/ci/changes.mjs --event pull_request --base origin/main --head HEAD
```

Or classify an explicit list (for example, from a review comment):

```sh
node tools/ci/changes.mjs --event pull_request --files docs/ci.md,plugins/pes/skills/statechart/scripts/pipeline.ts
```

## Branch protection

The `CI required` gate is implemented and tested. While the repository is private on a plan without rulesets, the required check cannot be configured (the API returns `403 Upgrade to GitHub Pro`). After the repository becomes public, or on a plan with rulesets:

1. Require the status check **`CI required`** on `main`.
2. Do not require the individual jobs; they are evidence for the aggregate and may be intentionally skipped.
3. Require a pull request before merging, and disallow force pushes to `main`.
4. Keep the workflow enabled for `pull_request`, `push` to `main`, `merge_group`, and `workflow_dispatch`.
5. Set the default `GITHUB_TOKEN` permission to read-only and keep secrets out of fork workflows.

The owner checklist is in [maintainers/releasing.md](maintainers/releasing.md). No suite in this document relies on repository secrets, so fork pull requests run the same checks with the same permissions.
