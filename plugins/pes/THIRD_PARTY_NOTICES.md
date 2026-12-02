# Third-Party Notices

**Personal Engineering Skills (PES)** incorporates MIT-licensed components from the following upstream sources. All original copyright notices, permission notices, and license texts are preserved in this repository. PES-authored files, namespace transforms, and policy overlays are clearly distinguished from third-party work.

| Component / Scope in PES | Upstream Source & Pinned Revision | Copyright | License |
|---|---|---|---|
| Core engineering skills, `principle-*` leaves, playbooks, `pes-mode` (derived from `poteto-mode`), `pes-setup` (derived from `setup-pstack`), `pes-help` (derived from `poteto-help`), `agents/pes-agent.md` (derived from `poteto-agent.md`), `agents/comment-sicko.md` | [`cursor/plugins` (`pstack/`)](https://github.com/cursor/plugins/tree/eb55343ae3a4756eb49fee9367d1e870992414b4/pstack) @ `eb55343ae3a4756eb49fee9367d1e870992414b4` | (c) 2026 Lauren Tan (poteto) | MIT ([LICENSE](LICENSE)) |
| `plugins/pes/skills/{deslop,fix-ci,fix-merge-conflicts,get-pr-comments,make-pr-easy-to-review,what-did-i-get-done}/` | [`cursor/plugins` (`cursor-team-kit/`)](https://github.com/cursor/plugins/tree/eb55343ae3a4756eb49fee9367d1e870992414b4/cursor-team-kit) @ `eb55343ae3a4756eb49fee9367d1e870992414b4` | (c) 2026 Cursor | MIT ([LICENSE-cursor-team-kit](LICENSE-cursor-team-kit)) |
| `plugins/pes/skills/{thermos,thermo-nuclear-review,thermo-nuclear-code-quality-review}/`, `plugins/pes/agents/thermo-nuclear-*-subagent.md` | [`cursor/plugins` (`thermos/`)](https://github.com/cursor/plugins/tree/eb55343ae3a4756eb49fee9367d1e870992414b4/thermos) @ `eb55343ae3a4756eb49fee9367d1e870992414b4` | (c) 2026 Cursor | MIT ([LICENSE-thermos](LICENSE-thermos)) |
| T3 Code port, `tools/install*.mjs`, `hooks/session-start.*`, `models.json`, `scripts/t3-sheet.mjs`, `watch-pr/settle.ts`, and T3-native substitutions | [`chhoumann/t3-pstack`](https://github.com/chhoumann/t3-pstack) @ `a3647e53ad32e4139d4a26ecaba31624118889af` (`v2.9.1`) | (c) 2026 Christian Bager Bach Houmann | MIT ([LICENSE](LICENSE)) |
| Session-start hook architecture, `read-sheet.sh`, `worktree-audit.sh` bash port, and T3/Claude rule adaptations (via `t3-pstack`) | [`michael-denyer/pstack-claude`](https://github.com/michael-denyer/pstack-claude) (merged through `t3-pstack` `1.0.14`) | (c) 2026 Michael Denyer | MIT ([LICENSE](LICENSE)) |
| Worktree-cleanup plain-remove prune step (via `t3-pstack`) | [`sergchil/jutsu`](https://github.com/sergchil/jutsu/commit/da9442422c72cc99442c1ce3500d2f2485234a31) @ `da9442422c72cc99442c1ce3500d2f2485234a31` | (c) 2026 Sergey Chilingaryan | MIT ([LICENSE](LICENSE)) |
| `vendor/tstack/skills/{file-pr,leaving-pr-comments,babysit-pr}/` (and bundled copies in `plugins/pes/skills/`) | [`t3dotgg/tstack`](https://github.com/t3dotgg/tstack) @ `11e37a74d0a6868c121cd0910ab2b3bd9873b92a` | (c) 2026 Theo Browne / t3dotgg | MIT ([vendor/tstack/LICENSE](vendor/tstack/LICENSE)) |

## PES-Authored Files & Modifications
- PES namespace transformation (`pes`, `pes-mode`, `pes-setup`, `pes-help`, `pes-agent`, `~/.config/pes/models.md`), `tools/sync-upstream.mjs`, `tools/validate-pes.mjs`, and `uninstall` support in `tools/install.mjs`.
- Personal policy overlay (`config/policy.md`), model template (`config/models.example.md`), `upstream.lock.yaml`, and `docs/*`.
