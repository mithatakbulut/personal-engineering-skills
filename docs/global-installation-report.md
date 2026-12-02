# Global Installation Report (Phase 1)

Date: 2026-12-02  
Status: **DONE — Global installation verified; Phase 2 not started**

## 1. Installed Versions & Pinned Commit Hashes

| Component | Version / Tag | Pinned Commit SHA | License |
|---|---|---|---|
| `chhoumann/t3-pstack` | `2.9.1` (`v2.9.1`) | `a3647e53ad32e4139d4a26ecaba31624118889af` (upstream `cursor/plugins` `eb55343ae3a4756eb49fee9367d1e870992414b4`) | MIT |
| `t3dotgg/tstack` (subset: `file-pr`, `leaving-pr-comments`, `babysit-pr`) | — | `11e37a74d0a6868c121cd0910ab2b3bd9873b92a` | MIT |

## 2. Modified Global Paths

- **Archived (removed from `~/.agents/skills/`, backed up)**: `arena`, `bro`, `how`, `interrogate`, `poteto-mode`, `sharpen`, `swarm`, `tdd`, `unslop`, `why`
- **Preserved untouched**: All 20 unrelated skills in `~/.agents/skills/` (verified via 1,948 file SHA-256 checksums).
- **Antigravity**:
  - `~/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/config/plugins/t3-pstack` (plugin `2.9.1` + `hooks.json`)
  - `~/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/config/GEMINI.md` (appended Personal Engineering Policy pointer & rules)
- **Codex**:
  - `~/.codex/plugins/` (`t3-pstack@t3-pstack` `2.9.1`, pinned `v2.9.1`, session-start hook trusted)
  - `~/.codex/t3-pstack-models.md` -> `~/.config/t3-pstack/models.md`
  - `~/.codex/AGENTS.md` (appended Personal Engineering Policy pointer)
  - `~/.agents/skills/{file-pr,leaving-pr-comments,babysit-pr}` -> symlinks to `vendor/tstack/skills/*`
- **Claude Code** (T3 instance disabled; managed by `t3-pstack` installer for `doctor` parity):
  - `~/.claude/plugins/` (`t3-pstack@t3-pstack` `2.9.1`, auto-update enabled)
  - `~/.claude/t3-pstack-models.md` -> `~/.config/t3-pstack/models.md`
- **OpenCode**:
  - `~/.config/opencode/skills/{file-pr,leaving-pr-comments,babysit-pr}` -> symlinks to `vendor/tstack/skills/*`
- **Model Routing Sheet**:
  - `~/.config/t3-pstack/models.md` (copied from `config/models.example.md`)

*(No provider credentials or auth files were read or modified; no Bun or extra runtimes were installed.)*

## 3. Backup Location & Manifest Verification

- **Backup Directory**: `/Users/mito/.t3-pstack-migration-backup-20261202-2008`
- **Manifest**: `/Users/mito/.t3-pstack-migration-backup-20261202-2008/manifest.tsv` (59 backed-up files with SHA-256 checksums and original paths; all 59 checksums verified `OK`)
- **Unrelated Skills Checksums**: `/Users/mito/.t3-pstack-migration-backup-20261202-2008/unrelated-skills.sha256` (1,948 files; all 1,948 verified `OK` post-install)

## 4. Post-Installation Validation Results

1. **Upstream `doctor`**: `node /tmp/phase0-research/chhoumann_t3-pstack/tools/install.mjs doctor` exited `0` — `Every check passes.` (0 failures, 0 warnings).
2. **Antigravity fresh session** (`antigravity/gemini-4-hydrogen`, `thought_level: medium`):
   - Confirmed `<RULE[user_global]>` contains the Personal Engineering Policy (`max_active_workers: 1`, `PR_READY`, `~/.config/t3-pstack/models.md`, `config/policy.md`).
   - Confirmed pre-loaded `<skills>` includes `poteto-mode`, `setup-pstack`, `deslop`, `fix-ci`, `fix-merge-conflicts`, `get-pr-comments`, `make-pr-easy-to-review`, `what-did-i-get-done` from `config/plugins/t3-pstack`.
   - Observed `executedModel: null` (**unknown**).
3. **Codex fresh session** (`codex/gpt-6.2-sol`, `reasoningEffort: high`):
   - Confirmed `AGENTS.md` policy loaded, `t3-pstack:poteto-mode` (`2.9.1`) and `~/.agents/skills/file-pr/SKILL.md` discovered/readable, and zero duplicate `poteto-mode` in `~/.agents/skills/`.
   - Observed `executedModel: "gpt-6.2-sol"`.
4. **OpenCode fresh session** (`opencode/opencode-go/deepseek-v4.1-flash`, `variant: high`):
   - Confirmed `file-pr`, `leaving-pr-comments`, and `babysit-pr` discovered in `~/.config/opencode/skills/` and `worker.md` readable via explicit absolute path.
   - Observed `executedModel: null` (**unknown**).

## 5. Known Limitations

- `executedModel` is `null` (**unknown**) on Antigravity and OpenCode; only Codex reports `executedModel`. Accepted `options` are echoed by `delegate_task` / `task_status`, not independently attested at runtime.
- `bun` is not installed, so `t3-pstack`'s `watch-pr` script is unused; use T3's `watch_pull_request` + `gh` or `vendor/tstack/skills/babysit-pr/scripts/pr-wait` (`python3`).
- OpenCode does not receive `t3-pstack` plugin skills automatically; continue passing explicit absolute paths in `delegate_task` briefs.

## 6. Available Skills & Invocation

- **Antigravity (T3 Coordinator)**: `/poteto-mode`, `/setup-pstack`, `/deslop`, `/fix-ci`, `/fix-merge-conflicts`, `/get-pr-comments`, `/make-pr-easy-to-review`, `/what-did-i-get-done` (or natural language + explicit path to `vendor/tstack/skills/{file-pr,leaving-pr-comments,babysit-pr}/SKILL.md`).
- **Codex**: `$t3-pstack:poteto-mode`, `$t3-pstack:setup-pstack`, `$t3-pstack:interrogate`, `$t3-pstack:arena`, `$t3-pstack:swarm`, plus `$file-pr`, `$leaving-pr-comments`, `$babysit-pr`.
- **OpenCode**: `file-pr`, `leaving-pr-comments`, `babysit-pr` natively; `t3-pstack` skills via explicit absolute path in `delegate_task` briefs.

## 7. Exact Rollback Instructions

To restore the pre-installation state completely:

```sh
BACKUP_DIR="$HOME/.t3-pstack-migration-backup-20261202-2008"
AGY_CFG="$HOME/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/config"

# 1. Verify backup integrity
(cd "$BACKUP_DIR" && tail -n +2 manifest.tsv | awk -F'\t' '{print $1 "  " $2}' | shasum -a 256 -c -)

# 2. Remove newly added t3-pstack, tstack symlinks, and models.md
rm -rf "$AGY_CFG/plugins/t3-pstack" "$HOME/.config/t3-pstack"
rm -f "$HOME/.claude/t3-pstack-models.md" "$HOME/.codex/t3-pstack-models.md"
rm -f "$HOME/.agents/skills"/{file-pr,leaving-pr-comments,babysit-pr}
rm -f "$HOME/.config/opencode/skills"/{file-pr,leaving-pr-comments,babysit-pr}

# 3. Restore backed-up skills and provider configs
cp -a "$BACKUP_DIR/agents-skills/"* "$HOME/.agents/skills/"
cp -a "$BACKUP_DIR/claude/"{installed_plugins.json,known_marketplaces.json} "$HOME/.claude/plugins/"
cp -a "$BACKUP_DIR/claude/settings.json" "$HOME/.claude/settings.json"
cp -a "$BACKUP_DIR/codex/"{config.toml,AGENTS.md} "$HOME/.codex/"
cp -a "$BACKUP_DIR/antigravity/"{GEMINI.md,config.json} "$AGY_CFG/"
```
