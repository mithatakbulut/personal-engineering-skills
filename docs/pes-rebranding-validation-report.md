# PES Rebranding & Migration Validation Report

Date: 2026-12-02  
PES Version: `0.1.0` (`VERSION`)  
Status: **DONE — Ready for global migration approval (no global files modified)**

## 1. Implementation Details

- **Independent distribution**:
  - Committed self-contained `plugins/pes/` (70 skills = 67 from `chhoumann/t3-pstack` + 3 bundled from `t3dotgg/tstack`, 4 agents, `hooks/`, `models.json`, `LICENSE*`, `THIRD_PARTY_NOTICES.md`).
  - Added `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json` pointing to `./plugins/pes` at version `0.1.0`.
  - Adapted `tools/install.mjs` + `tools/install/*.mjs` (with PES-authored `tools/install/uninstall.mjs`) so `node tools/install.mjs install|update|doctor|uninstall` works directly from a clean checkout with zero upstream cloning or Bun dependency.
- **Maintainer-only upstream sync**:
  - `tools/sync-upstream.mjs` verifies pinned commits in `upstream.lock.yaml` (`t3-pstack@a3647e53`, `tstack@11e37a74`), fails loudly on unpinned checkouts unless `--allow-unpinned` is passed, applies deterministic PES transforms, recomputes `tools/frozen-hooks.json`, and is idempotent across repeated runs.
  - `tools/validate-pes.mjs` validates `VERSION` parity, `SKILL.md` frontmatter names, relative `../<skill>/SKILL.md` links, zero stale `t3-pstack`/`poteto-*`/`setup-pstack` identifiers, and required license/notice files.
- **Configuration & docs**:
  - Updated `config/models.example.md`, `config/policy.md`, `docs/usage-guide.md`, and `docs/field-evaluation.md` to `pes` / `pes-mode` / `pes-setup` / `~/.config/pes/models.md`.

## 2. Licensing & Provenance Audit

All incorporated third-party components are MIT-licensed and preserved with original copyright notices:
- `LICENSE` (Lauren Tan, Michael Denyer, Christian Bager Bach Houmann)
- `LICENSE-cursor-team-kit` (Cursor)
- `LICENSE-thermos` (Cursor)
- `vendor/tstack/LICENSE` (t3dotgg)
- `THIRD_PARTY_NOTICES.md` & `README.md` document exact upstream repositories, pinned commit SHAs, copyright holders, and file scopes, clearly distinguishing third-party code from PES-authored overlays and tooling.

## 3. Test Results

### 3.1 Deterministic Validation & Reproducibility
- `node tools/sync-upstream.mjs --t3-pstack /tmp/phase0-research/chhoumann_t3-pstack --tstack /tmp/phase0-research/tstack` (run twice consecutively): Exit `0`, reproducible output.
- `node tools/validate-pes.mjs`: Exit `0` — `PES validation PASSED: 70 skills, version 0.1.0, zero stale identifiers or broken links.`
- `node plugins/pes/skills/pes-setup/scripts/t3-sheet.mjs config/models.example.md /tmp/pes-catalog.json`: Exit `0` — `ok: every role line parses and dispatches on this T3`.
- `python3 plugins/pes/skills/babysit-pr/scripts/pr-wait --help`: Exit `0`.

### 3.2 Isolated `HOME` Lifecycle Test (Clean Checkout, Zero `/tmp/phase0-research` Dependency)
Copied only the PES repo files into `/tmp/pes-clean-checkout` and ran under `env -i` in `/tmp/pes-iso-home` with pre-existing `unrelated-demo/SKILL.md` and `user-note.txt`:
1. **Fresh install** (`node /tmp/pes-clean-checkout/tools/install.mjs install`): Exit `0` — `6 changes. Every check passes, 2 warnings.`
2. **Repeat install** (same command): Exit `0` — `Nothing to change. Every check passes, 2 warnings.`
3. **Update with `models.md` & `--catalog`**: Exit `0` — `2 changes. Every check passes, 1 warning.` (`ok machine sheet valid: every line parses and dispatches on the catalog`).
4. **Doctor**: Exit `0` — `Every check passes, 1 warning.` (only Kiro CLI absent).
5. **Uninstall** (`node /tmp/pes-clean-checkout/tools/install.mjs uninstall`): Exit `0` — `6 changes. Every check passes.` Removed `pes@pes`, `~/.config/pes`, Antigravity `plugins/pes`, and host `pes-models.md` symlinks while preserving `unrelated-demo/SKILL.md` and `user-note.txt`.
6. **Rollback**: Restored `/tmp/pes-iso-backup` snapshot and verified pre-install files intact.

### 3.3 Sequential Behavioral Preservation Tests (`max_active_workers: 1`)
| Run | Provider / Model | Options | Result | Observed `executedModel` |
|---|---|---|---|---|
| 1 | `antigravity/gemini-4-hydrogen` | `thought_level=medium` | Verified `plugins/pes/skills/pes-mode/SKILL.md` (`pes-agent`, `skills/pes-mode/worker.md`) and `config/policy.md` (`max_active_workers: 1`, `PR_READY`, no `shipping`/`autopilot-full`). Caught `"poteto's"` in `SKILL.md:3` description -> fixed in `sync-upstream.mjs`. | `null` (**unknown**) |
| 2 | `codex/gpt-6.2-sol` | `reasoningEffort=high` | Verified `interrogate`, `arena`, and `swarm` all read `~/.config/pes/models.md` (fallback `pes-models.md`) with zero broken links or stale identifiers. | `gpt-6.2-sol` (reported in completion) |
| 3 | `opencode/opencode-go/deepseek-v4.1-flash` | `variant=high` | Verified `pes-mode/worker.md` self-bootstraps via `pes` paths and `file-pr/SKILL.md` contains no merge commands. | `null` (**unknown**) |

## 4. Before / After Migration Comparison

| Dimension | Before (`t3-pstack` + `tstack`) | After (`PES 0.1.0`) |
|---|---|---|
| Install source | External GitHub `chhoumann/t3-pstack` + separate `vendor/tstack` symlinks | Single self-contained repo (`plugins/pes/`, `tools/install.mjs`) |
| Namespace & commands | `/t3-pstack:poteto-mode`, `setup-pstack`, `poteto-help` | `/pes:pes-mode`, `pes-setup`, `pes-help`, `pes-agent` |
| Model sheet path | `~/.config/t3-pstack/models.md` | `~/.config/pes/models.md` |
| Uninstall support | Not included upstream | `node tools/install.mjs uninstall` |
| Engineering behavior | Serial (`max_active_workers: 1`), no-merge (`PR_READY`), 70 skills | Identical behavior preserved |

## 5. Known Limitations

- `executedModel` remains `null` (**unknown**) for Antigravity and OpenCode in T3 `delegate_task` responses.
- `bun` is not installed (`pes-mode/scripts/watch-pr` is unused; use T3 `watch_pull_request` + `gh` or `babysit-pr/scripts/pr-wait`).
- `plugins/pes/skills/pes-mode/scripts/bun.lock` retains upstream's `@cursor-skill/poteto-mode-tools` lockfile package name (not used at runtime without Bun).

## 6. Global Migration Instructions (Requires User Approval)

1. **Back up** current global `t3-pstack` state (`~/.config/t3-pstack/models.md`, Antigravity `config/plugins/t3-pstack`, `GEMINI.md`, `~/.codex/AGENTS.md`, `~/.codex/plugins`, `~/.claude/plugins`, `~/.agents/skills/{file-pr,leaving-pr-comments,babysit-pr}`, `~/.config/opencode/skills/{file-pr,leaving-pr-comments,babysit-pr}`).
2. **Remove** `t3-pstack` plugin registrations and `t3-pstack` Antigravity directory so zero duplicate skills remain.
3. **Install PES `0.1.0`**:
   ```sh
   node tools/install.mjs install
   mkdir -p ~/.config/pes && cp config/models.example.md ~/.config/pes/models.md
   node tools/install.mjs update
   node tools/install.mjs doctor
   ```
4. **Update** Antigravity `GEMINI.md`, Codex `AGENTS.md`, and OpenCode symlinks (`~/.config/opencode/skills/{file-pr,leaving-pr-comments,babysit-pr}` -> `plugins/pes/skills/*`).
5. **Rollback**: Restore the timestamped backup and run `node tools/install.mjs uninstall` if needed.
