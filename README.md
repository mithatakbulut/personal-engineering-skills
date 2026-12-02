# Personal Engineering Skills (PES)

**Version `0.1.0`** — An independently installable, Git-versioned engineering skill distribution for [T3 Code](https://github.com/pingdotgg/t3code), supporting **Antigravity**, **Codex**, **Claude Code**, and **OpenCode** with serial execution (`max_active_workers: 1`), explicit model routing (`~/.config/pes/models.md`), and no-merge PR defaults (`PR_READY`).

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

See [docs/usage-guide.md](docs/usage-guide.md) for full usage, [config/policy.md](config/policy.md) for serial/no-merge policy, and [docs/pes-rebranding-plan.md](docs/pes-rebranding-plan.md) for architecture.

## Maintainer Upstream Sync

Upstream pins live in [upstream.lock.yaml](upstream.lock.yaml). Maintainers can re-apply deterministic PES transforms from local upstream checkouts using:

```sh
node tools/sync-upstream.mjs --t3-pstack <path> --tstack <path>
node tools/validate-pes.mjs
```

## License & Credits

PES is MIT-licensed ([LICENSE](LICENSE)). It builds on MIT-licensed work by Lauren Tan (`cursor/plugins/pstack`), Cursor (`cursor-team-kit`, `thermos`), Christian Bager Bach Houmann (`chhoumann/t3-pstack`), Michael Denyer (`pstack-claude`), Sergey Chilingaryan (`jutsu`), and `t3dotgg/tstack`. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full attributions, commit hashes, and copyright notices.
