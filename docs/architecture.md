# Architecture

PES is a skill distribution for T3 Code. It ships one plugin, an installer that converges supported host homes on that plugin, a machine-local model sheet, and a policy overlay. There is no server, daemon, proxy, or custom orchestrator.

## Repository layout

```text
README.md                  User entry point
CONTRIBUTING.md            Contributor workflow
SECURITY.md                Vulnerability reporting and boundaries
CHANGELOG.md               Release notes
LICENSE*                   MIT licenses for PES and redistributed components
THIRD_PARTY_NOTICES.md     Attribution and pinned revisions
VERSION                    Distribution version
package.json               npx entry point and packaged file list
upstream.lock.yaml         Pinned upstream repositories and commits
config/
  models.example.md        Commented model-sheet example
  policy.md                Serial, no-fallback, no-merge policy overlay
plugins/pes/               The installable plugin: skills, hooks, agents, assets
tools/
  install.mjs              Installer CLI: install, update, doctor, uninstall
  install/                 Per-host adapters, home discovery, locking, sheet migration
  backup.mjs               Backup and restore for PES-managed paths
  plugin.mjs               Plugin paths and hook digests
  sync-upstream.mjs        Deterministic regeneration from pinned upstream
  validate-pes.mjs         Distribution validator
  verify-upstream.mjs      Network regeneration and drift check
  test-hardening.mjs       Installer, backup, hook, and policy regressions
  ci/                      Change detection and merge-gate logic
tests/statechart/          Maintainer statechart suite, outside the plugin
vendor/tstack/             Vendored tstack license and source provenance
docs/                      User, contributor, maintainer, and evaluation docs
```

## Distribution model

The plugin is generated from two pinned upstream checkouts, plus the pinned `cursor/plugins` revision that t3-pstack carries. PES then applies deterministic transforms:

- `chhoumann/t3-pstack` at `a3647e53ad32e4139d4a26ecaba31624118889af` supplies the T3 port, skills, installers, and hooks.
- `cursor/plugins` at `eb55343ae3a4756eb49fee9367d1e870992414b4` supplies the pstack, cursor-team-kit, and thermos content that t3-pstack carries.
- `t3dotgg/tstack` at `11e37a74d0a6868c121cd0910ab2b3bd9873b92a` supplies `file-pr`, `leaving-pr-comments`, and `babysit-pr`, vendored into the plugin.

`tools/sync-upstream.mjs` rebuilds `plugins/pes`, the installer tools, and the marketplace manifests from those commits. Transformations rename the namespace, apply PES policy overlays, rewrite distribution URLs, and set shared metadata. A set of `REQUIRED_OVERLAYS` makes the sync fail if an upstream change stops an overlay from applying.

Files in `PRESERVED_FILES` are PES-owned and copied through byte for byte. They include the PES installer adapters and the skills PES maintains directly. `tools/verify-upstream.mjs` fetches the pinned commits, regenerates twice, validates the result, and fails if the committed managed tree differs.

Licenses and notices are byte-identical to their canonical sources. Duplicate license copies under the plugin and its skill references are deliberate: each independently distributed plugin or skill must carry its notices.

## Install lifecycle

`tools/install.mjs` discovers the homes T3 Code can start:

- Claude Code, Codex, and Kiro defaults, plus `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, and `KIRO_HOME`.
- Every `claudeAgent`, `codex`, `antigravity`, and `kiro` provider instance in T3's `settings.json`, enabled or not.
- Additional homes named by `--claude-home`, `--codex-home`, and `--kiro-home`.

For each home it checks the marketplace source, installs or repairs the plugin, and verifies the result:

| Host | Mechanism |
|---|---|
| Claude Code | `claude plugin` at user scope; PES entries in `settings.json`, `known_marketplaces.json`, and `installed_plugins.json`. A drifted file at the recorded version is reinstalled |
| Codex | `codex app-server` JSON-RPC; plugin install, marketplace ref pinned to `v<version>`, hook trust written with the hash Codex reports. The hook file is pinned by digest |
| Antigravity | A plugin copy in each T3 profile, a generated platform `hooks.json`, an install record with hashes and modes, and local-change preservation |
| Kiro | A plugin copy at `<home>/pes`, one skill link per skill, and `hooks/pes.json` with SessionStart and PostCompact |

Writes use PES home locks, temporary paths, and atomic renames. A failed install rolls back files it created and preserves files it did not own. `doctor` checks the same homes without writing PES files, though starting the Codex app-server can refresh a Git marketplace.

The model sheet is one file per machine at `~/.config/pes/models.md`, or under `$XDG_CONFIG_HOME`. The installer moves a legacy `pes-models.md` sheet there and leaves a link or copy at the old path so older releases read the same file.

`tools/backup.mjs` records only PES-managed paths and sanitizes credential-shaped values. Restore reports `EXACT_RESTORED`, `PARTIAL_PRESERVED`, `FAILED`, or `DRY_RUN`; the last three preserve user changes and name them. The home lock orders PES commands, not a provider process writing its own home.

## Runtime boundaries

| Layer | Owns |
|---|---|
| T3 Code | Threads, worktrees, provider instances, tool injection, delegation, task state |
| Host harness | Model calls, credentials, skill discovery, sandbox and permissions |
| PES plugin | Workflow instructions, playbooks, skills, principles, routing text |
| Model sheet | Role-to-target choices for this machine |
| Project repository | Build, test, and behavioral verification; its own instructions |
| GitHub | Pull requests, checks, review, protected branches |

A skill is an instruction, not a security boundary. Serial execution, no fallback, read-only review, approval gates, and no-merge delivery are prompt-level policies. The deterministic parts are the validator, the installer and uninstaller ownership checks, the backup containment rules, and CI.

## Verification pipeline

1. `node tools/validate-pes.mjs` checks licenses, attribution, manifest versions, required files, skill frontmatter, stale identifiers, package metadata, current docs links, and personal-path leakage.
2. `node --test tools/test-hardening.mjs` covers installer convergence, drift repair, rollback, backup containment, locking, hook parity, and policy text.
3. `node tools/verify-upstream.mjs` proves the committed managed tree reproduces from the pinned upstream commits.
4. CI selects suites from changed paths and gates on the `CI required` check. See [ci.md](ci.md).

## PR watcher contract

PES supports three watcher paths with one behavior:

| Path | Runtime | Role |
|---|---|---|
| `plugins/pes/skills/pes-mode/scripts/watch-pr` | Bun + Commander | Rich local watcher: single PR, stack, queued stack, NDJSON or pretty output |
| `plugins/pes/skills/babysit-pr/scripts/pr-wait` | Python 3 standard library | Bun-free fallback and non-T3 watcher |
| T3 `watch_pull_request` / `unwatch_pull_request` | T3 Code | Preferred inside T3 |

Both file-based watchers keep one watcher per PR, read required checks from the base branch, decide the verdict on the current head SHA, treat a missing check as pending, stop with a nonzero status on a failed required check or a `DIRTY`/`BEHIND` base, never merge, keep state per PR, and exit instead of polling forever. They are not run together for the same PR. T3 owns its own watch lifecycle, and the caller unwatches on every terminal path.

Consolidating the two file-based watchers would either add Bun to the base install or drop the no-Bun path, so the split is intentional. A future consolidation must keep the Python contract and the Bun policy tests.
