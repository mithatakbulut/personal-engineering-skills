# Contributing

PES is a small distribution with a large generated surface. Most changes are either PES-owned text and code, or upstream content that must survive regeneration. Knowing which one you are editing is the main thing.

## Set up a checkout

```sh
git clone https://github.com/mithatakbulut/personal-engineering-skills.git
cd personal-engineering-skills
node tools/validate-pes.mjs
```

Node 20 or later is required. There are no npm dependencies for the validator, installer, backup tool, or hardening suite.

To try an install without touching your real homes, use a disposable environment:

```sh
tmp=$(mktemp -d)
HOME="$tmp" T3CODE_HOME="$tmp/.t3" node tools/install.mjs doctor
```

## Repository map

| Path | Ownership |
|---|---|
| `plugins/pes/` | Generated from pinned upstream, except `PRESERVED_FILES` |
| `tools/install*`, `tools/plugin.mjs`, `tools/frozen-hooks.json`, marketplaces | Generated with PES transforms |
| `config/policy.md` | PES-owned policy overlay |
| `docs/`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md` | PES-owned documentation |
| `tools/sync-upstream.mjs`, `tools/validate-pes.mjs`, `tools/verify-upstream.mjs`, `tools/test-hardening.mjs` | PES-owned tooling |
| `tests/statechart/` | Maintainer test suite, outside the shipped plugin |
| `vendor/tstack/` | Vendored provenance and license |

## Checks

Run these before opening a pull request:

```sh
node tools/validate-pes.mjs
node --test tools/test-hardening.mjs
node --test plugins/pes/skills/pes-setup/scripts/save-sheet.test.mjs
node --test plugins/pes/skills/pr-visual-evidence/scripts/evidence.test.mjs
node --test plugins/pes/skills/pes-mode/scripts/live-progress/progress.test.mjs
node --test tools/ci/changes.test.mjs tools/ci/gate.test.mjs
node tools/verify-upstream.mjs
```

`verify-upstream` needs the network and takes a few minutes. Run it for any change under `plugins/pes`, `tools/install`, the manifests, a pin, or the vendored upstream files. CI runs it automatically for those paths.

Optional suites:

```sh
npm ci --prefix tests/statechart --ignore-scripts --no-audit --no-fund
node --disable-warning=ExperimentalWarning --test tests/statechart/*.test.ts

cd plugins/pes/skills/pes-mode/scripts
bun install --frozen-lockfile
bun test watch-pr

pwsh ./tools/test-windows.ps1   # Windows only
```

## Editing generated content

Do not edit a generated file directly. The next sync replaces it.

- To change generated output, edit the transform in `tools/sync-upstream.mjs`, add the text to `REQUIRED_OVERLAYS`, regenerate, and confirm `verify-upstream`.
- To make a file PES-owned, add it to `PRESERVED_FILES` in `tools/sync-upstream.mjs` and to the matching list in `tools/ci/changes.mjs`. A test asserts the lists match.
- To add a new PES-only skill, place it under `plugins/pes/skills/<name>/` with a `SKILL.md` whose frontmatter `name` matches the directory, add it to `PRESERVED_FILES`, and run the validator. Then add it to the catalog in `docs/skills.md`.
- To update a pin, follow [docs/maintainers/upstream-sync.md](docs/maintainers/upstream-sync.md).

License files must remain byte-identical to their canonical source. Duplicate copies under the plugin and its skill references are required by distribution boundaries; do not remove them to reduce duplication.

## Documentation changes

- Keep user documentation in `docs/` and maintainer procedures in `docs/maintainers/`.
- `node tools/validate-pes.mjs` checks relative links, required files, versions, stale upstream identifiers, and personal absolute paths.
- Update `docs/skills.md` when a skill or playbook is added, renamed, or removed. Verify counts against the directories rather than copying an old number.
- Describe actual behavior. Do not claim that an instruction-based policy is enforced, or that a live provider behavior was tested when it was not.

## Pull requests

Keep changes small and focused. A pull request should state:

- the problem and why it matters;
- what changed and what deliberately did not;
- the commands you ran and their results;
- any behavior that is structurally verified but not live-tested;
- visual evidence for a user-visible change, or why none applies.

Use a problem-first title and body. Do not include secrets, personal paths, session IDs, or private repository details. Do not weaken a test to get a green run; update it when the expected behavior intentionally changed.

PES stops at a reviewed, green pull request. Maintainers merge; a contributor does not merge their own pull request.

## Reporting bugs and proposing changes

Use the issue templates for a bug report or a feature request. Include the host, operating system, Node version, PES version from `VERSION`, the command, the exact error, and what you expected. Redact credentials and account details.

Report a security vulnerability privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Style

Plain language, concrete nouns, short paragraphs. No marketing claims and no emoji walls. A change earns its place by fixing an observed problem or removing something confusing. New abstractions and new dependencies need a reason that the existing tools cannot meet.
