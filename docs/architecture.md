# Architecture and installation

## Layers

1. T3 Code is the interaction layer and owns agent/thread execution, provider instances, tool injection, worktree binding and histories.
2. Existing provider harnesses own model calls, credential handling, skill discovery, and sandbox/permission controls.
3. One selected pstack port owns engineering playbooks and task-specific process; selected tstack skills fill documented gaps.
4. Personal overlay supplies user preferences, workflow constraints and small additional skills.
5. Project-local files define real build/test/behavior and domain rules. GitHub handles PRs and protected checks.

No new persistent service. A skill is an instruction, not a security boundary. Global skills must not override higher-priority user or repository constraints. Project overrides may restrict workflow but must not silently enable broader permissions or auto-merge.

## Proposed source repository (not all directories needed on day one)

```text
engineering-skills/
  README.md
  AGENTS.md
  docs/                       # this planning package and decision records
  upstream.lock.yaml          # sources, commits, selected skills, dependencies
  skills/                     # only original overlays / custom additions
    issue-to-pr/SKILL.md       # only if no existing safe equivalent
    bootstrap-project/SKILL.md # optional thin composition
  config/
    profiles.example.yaml     # only if port config cannot express needed policy
    policy.md
  scripts/
    install.sh                # optional, review/dry-run first
    doctor.sh
    update.sh
  tests/                      # installer, lint, config, tiny smoke fixtures
  CHANGELOG.md
```

Do not vendor multiple full skill packs unnecessarily. Prefer upstream pins and dependency-closed selections with an auditable install manifest. If redistribution is chosen, retain applicable notices and distinguish modified files. No secrets in Git, no personal project data in public source. Keep the independent benchmark in its own repository/checkout.

## Global and project-local boundaries

| Global versioned | Project-local versioned | Device-private |
|---|---|---|
| Shared engineering skills, templates, policies | AGENTS.md, architecture decisions, domain rules, feature map | Provider auth, keys, local provider instance IDs |
| Example role preferences, source pins | Build/test/verify commands and fixture definitions | Resolved model/effort bindings, optional private logs |
| Installation and update metadata | Project verification skill and tests | Install manifest and local configuration overrides |

Prefer the actual selected port's config path. If it uses a human-readable model mapping, do not create a second YAML system just for aesthetics. For Claude/Codex, port docs mention global `~/.agents/skills` and `.claude` symlinks; verify actual resolution for each harness. Avoid same-name project/global duplicates. For OpenCode and other harnesses, determine real supported directories and invocation syntax locally. Never assume T3 itself reads a universal global directory.

## Install/update lifecycle

- Preflight: check `git`, `gh`, supported provider versions and optional `bun`/`python3`; check tool exposure, local auth state without dumping tokens, path permissions and conflicts.
- Stage pinned sources in temporary directory. Validate skill metadata, relative links, scripts and dependency closure. Reject unexpected symlink targets/path traversal.
- Dry-run describes exact new/updated files; never overwrite unmanaged skills or modify unrelated settings. User explicitly approves first global installation.
- Install atomically where practical, with a managed manifest and previous snapshot for rollback. Test in isolated HOME first. Do not create global shell startup hooks automatically.
- Verify a new T3 session sees master and project-specific skills, selected child sees its brief, and no provider-specific collisions occur. Restart/reload only where needed.
- Update only after reviewed source diffs and regression tests; lock release during experiments. Uninstall removes managed paths only, leaves pre-existing user files intact.

## Project onboarding

Prefer upstream verification creation/maintenance. The project should provide documented setup, run, lint, unit/integration test, browser verification, known fixtures, and env prerequisites. Use AGENTS.md for minimal navigation; link detailed docs instead of copying them into global prompts. A proposed local path like `.engineering/feature-map.md` is only a convention, not a discovery mechanism; put actual SKILL.md where the harness expects or pass an explicit verified path. Do not overwrite existing AGENTS.md or tests. Use disposable test data, never production credentials.

## Verification and authority boundaries

CI may run on a pushed branch/draft PR while local checks occur before PR filing. A created PR is not necessarily ready or merged. Only mark ready after required checks for its current head succeed. Use protected branch rules/required checks, independently controlled workflows and restricted credentials when guarantees matter. A Git SHA identifies a candidate but does not make an agent-controlled branch immutable; check head identity again when making a readiness claim. Local evidence files are diagnostic, not tamper-proof. Missing/unknown evidence remains unknown, not success. Do not give agents administrative rights or bypass protection.

## PR watcher contract (current)

PES has two watcher implementations with one shared behavioral contract:

| Path | Runtime | Role |
|---|---|---|
| `plugins/pes/skills/pes-mode/scripts/watch-pr` | Bun + Commander | Full local watcher: single PR, stack, queued stack, NDJSON/pretty output |
| `plugins/pes/skills/babysit-pr/scripts/pr-wait` | Python 3 standard library | Bun-free fallback and non-T3 watcher: one PR, event lines, bounded polling |
| T3 `watch_pull_request` / `unwatch_pull_request` | T3 Code | Event-driven watcher inside T3; preferred when available |

Rules that both file-based watchers keep: one watcher per PR, required checks
read from the base branch, the current head SHA decides a verdict, a missing
check counts as pending, a failed required check or a DIRTY/BEHIND base stops
with a nonzero status, no merge is performed or implied, state is per PR, and
the watcher exits rather than polling forever. `pr-wait` remains the supported
path where Bun is not installed; `watch-pr` is the richer path where Bun is
present. They are not run together for the same PR. T3 owns its own watch
lifecycle, and the coordinator calls `unwatch_pull_request` on every terminal
path.

This is a documented compatibility split, not two competing policies. A future
consolidation can keep the Python CLI contract and reuse the Bun policy tests,
but it must not force Bun into the base install or drop the no-Bun path.
