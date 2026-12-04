# Personal Engineering Skills (PES)

**Version `0.1.0`** — An independently installable, Git-versioned engineering skill distribution for [T3 Code](https://github.com/pingdotgg/t3code). It installs and auto-activates inside T3 sessions for **Claude Code**, **Codex**, **Antigravity**, and **Kiro**; **OpenCode** is supported for explicit delegated work through absolute skill paths, not an automatic global install. Defaults are serial execution (`max_active_workers: 1`), explicit model routing (`~/.config/pes/models.md`), and no-merge PR delivery (`PR_READY`). See [docs/capability-matrix.md](docs/capability-matrix.md) for exactly what is verified per host.

PES is a derivative distribution maintained by PES Maintainers. It inherits its engineering skills, playbooks, and agents from Lauren Tan's [pstack](https://github.com/cursor/plugins/tree/main/pstack) and Cursor's [cursor-team-kit](https://github.com/cursor/plugins/tree/main/cursor-team-kit) and [thermos](https://github.com/cursor/plugins/tree/main/thermos). Its T3 workflows and installer build on Christian Bager Bach Houmann's [t3-pstack](https://github.com/chhoumann/t3-pstack), which incorporates work from Michael Denyer's [pstack-claude](https://github.com/michael-denyer/pstack-claude) and Sergey Chilingaryan's [jutsu](https://github.com/sergchil/jutsu).

PES adds the [policy overlay](config/policy.md), which defaults to one active worker (`max_active_workers: 1`), disables adaptive effort (`# adaptive effort: off`), keeps adaptive model routing opt-in and off by default (`# adaptive routing: off`), forbids automatic fallback after a configured model is rejected, and stops PR delivery at `PR_READY` unless you authorize a merge. It gates consequential live-service browser actions behind explicit approval through `supervised-browser` while leaving localhost, isolated previews, read-only research, and ordinary engineering autonomous. PES bundles the `file-pr`, `leaving-pr-comments`, and `babysit-pr` skills from [tstack](https://github.com/t3dotgg/tstack). Its `pr-visual-evidence` skill captures real before/after screenshots, short recordings, terminal or API output, and benchmark results, then publishes them through GitHub's native attachment store without committing media. It also adds [upstream sync](tools/sync-upstream.mjs), [distribution validation](tools/validate-pes.mjs), installer `uninstall`, and rollback hardening.

## Quick Start

Install from a local checkout (Node 20+ required; no Bun or upstream cloning needed):

```sh
node tools/install.mjs install
node tools/install.mjs doctor
```

For a quick edit in a native T3 side chat, enter `/side Configure PES models` (or `/btw Configure PES models`). Ask for a role or panel change, or say “revert the last change”.

For full setup in a T3 Code session:
- Antigravity / Claude Code: `/pes:pes-setup`
- Codex: `$pes:pes-setup`

And start a task:
- Antigravity / Claude Code: `/pes:pes-mode <task>`
- Codex: `$pes:pes-mode <task>`

See [docs/usage-guide.md](docs/usage-guide.md) for full usage, [config/policy.md](config/policy.md) for serial/no-merge policy, [docs/architecture.md](docs/architecture.md) for architecture, and [docs/capability-matrix.md](docs/capability-matrix.md) for supported and unverified host modes.

## Maintainer Upstream Sync

Upstream pins live in [upstream.lock.yaml](upstream.lock.yaml). Maintainers can re-apply deterministic PES transforms from local upstream checkouts using:

```sh
node tools/sync-upstream.mjs --t3-pstack <path> --tstack <path>
node tools/validate-pes.mjs
node --test tools/test-hardening.mjs
node --test plugins/pes/skills/pr-visual-evidence/scripts/evidence.test.mjs
```

`node tools/verify-upstream.mjs` fetches the pinned commits itself, regenerates twice in disposable checkouts, validates the result, and fails if the committed managed output differs. CI (`.github/workflows/ci.yml`) runs it when upstream-managed files, pins, fixtures, or upstream tooling change, and as part of the full matrix on `main`, manual dispatch, and merge queue. Offline tests use curated excerpts, so only this command proves the output came from the pinned upstream. See [docs/ci.md](docs/ci.md) for the change-aware suite map and the local commands.

Before updating a machine, `node tools/backup.mjs create` records the PES-managed paths privately; `node tools/backup.mjs restore --dir <backup>` puts them back after a failed update and reports anything it had to preserve.

## License & Credits

PES is MIT-licensed. See the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md) for copyright notices and pinned upstream revisions.
