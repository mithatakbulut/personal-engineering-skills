# PES Rebranding & Open-Source Migration Plan

Date: 2026-12-02  
Status: **APPROVED IN PRINCIPLE (Amended) — Implementing distribution-ready repo; global rollout awaits approval**

## 0. Amendments (Independent Distribution & Maintainer Sync)
- **Independent distribution**: Commit the complete, distribution-ready `plugins/pes/` tree and `tools/install.mjs` in this repository at version `0.1.0` (`VERSION`). Installation works from a clean checkout without cloning or transforming upstream repositories.
- **Maintainer-only upstream sync**: `tools/sync-upstream.mjs` + `upstream.lock.yaml` run only for maintainers, applying deterministic namespace transforms and explicit PES overlays, failing loudly on unmapped upstream changes, and producing a reviewable Git diff before acceptance.
- **Uninstall & lifecycle**: `tools/install.mjs` supports `install`, `update`, `doctor`, and `uninstall`, tested in an isolated `HOME` from a clean checkout.

## 1. Target PES Identity & Namespace

| Surface | Current (`t3-pstack` / `tstack`) | Target (`PES`) |
|---|---|---|
| Project / Plugin / Marketplace Name | `t3-pstack` | `pes` (`Personal Engineering Skills`) |
| Primary Mode Skill | `poteto-mode` (`/t3-pstack:poteto-mode`, `$t3-pstack:poteto-mode`) | `pes-mode` (`/pes:pes-mode`, `$pes:pes-mode`) |
| Setup Skill | `setup-pstack` | `pes-setup` |
| Help Skill | `poteto-help` | `pes-help` |
| Delegate Persona Agent | `poteto-agent` (`agents/poteto-agent.md`) | `pes-agent` (`agents/pes-agent.md`) |
| Config Directory & Model Sheet | `~/.config/t3-pstack/models.md` (`t3-pstack-models.md`) | `~/.config/pes/models.md` (`pes-models.md`) |
| Policy File | `config/policy.md` | `~/.config/pes/policy.md` (and repo `config/policy.md`) |
| Install Manifest (Kiro/Local) | `.t3-pstack-install.json` | `.pes-install.json` |

### Skills Kept With Descriptive Names
Generic engineering skills (`tdd`, `architect`, `arena`, `swarm`, `interrogate`, `how`, `why`, `deslop`, `fix-ci`, `fix-merge-conflicts`, `get-pr-comments`, `make-pr-easy-to-review`, `what-did-i-get-done`, `create-verification-skill`, `maintain-verification-skill`, `thermo-nuclear-review`, `thermo-nuclear-code-quality-review`, `file-pr`, `leaving-pr-comments`, `babysit-pr`, `principle-*`, `comment-sicko`) keep their descriptive names to avoid gratuitous churn and preserve muscle memory.

## 2. Audit of Affected Files & Hardcoded References

### 2.1 Current Repository (`personal-engineering-skills`)
- `upstream.lock.yaml` — Add PES transform/sync metadata alongside pinned upstream SHAs.
- `config/models.example.md` & `config/policy.md` — Update references from `~/.config/t3-pstack/models.md` and `t3-pstack` to `~/.config/pes/models.md` and `pes`.
- `docs/usage-guide.md`, `docs/field-evaluation.md` — Update commands and paths to `/pes:pes-mode`, `$pes:pes-mode`, `/pes:pes-setup`, and `~/.config/pes/models.md`.
- `vendor/tstack/skills/{file-pr,leaving-pr-comments,babysit-pr}` — Audited: **zero** hardcoded `tstack` or `pstack` references in `SKILL.md`s; can be bundled cleanly under `plugins/pes/skills/` or linked from `vendor/tstack/` with `THIRD_PARTY_NOTICES.md` attribution.

### 2.2 Vendored / Derived `t3-pstack` Plugin & Tooling
1. **Plugin & Marketplace Manifests**:
   - `.claude-plugin/marketplace.json`, `.agents/plugins/marketplace.json`
   - `plugins/pes/.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json` (update `name`, `displayName`, `description`, `homepage`, `repository`, `agents/pes-agent.md`).
2. **Hooks**:
   - `plugins/pes/hooks/session-start.sh` & `session-start.ps1`: hardcoded `t3-pstack`, `t3-pstack-models.md`, `skills/setup-pstack/scripts/read-sheet.sh`, `t3-pstack:<name>`.
   - `plugins/pes/hooks/session-start-context.md`: hardcoded `t3-pstack, pstack for T3 Code`, `t3-pstack:poteto-mode`, `~/.config/t3-pstack/models.md`.
   - `plugins/pes/hooks/hooks.json` & `codex-hooks.json`.
3. **Skills & Agent Cross-References**:
   - `skills/pes-mode/SKILL.md`, `worker.md`, `playbooks/*.md`, `references/*.md` (relative `../<skill>/SKILL.md` links, `poteto-agent` persona refs, `setup-pstack` refs, `t3-pstack` plugin root lookup paths).
   - `skills/pes-setup/SKILL.md` & `scripts/t3-sheet.mjs` (`~/.config/t3-pstack/models.md`, `t3-pstack-models.md`).
   - `skills/pes-help/SKILL.md` and any `../poteto-mode/` or `../setup-pstack/` links across the 67 skills.
   - `agents/pes-agent.md` (references `poteto-mode` in full).
4. **Installer & Doctor (`tools/install.mjs` & `tools/install/*.mjs`)**:
   - `tools/install.mjs`, `tools/install/{antigravity,claude,codex,kiro,sheet,common,homes}.mjs` — hardcoded `DIR = "t3-pstack"`, `HOME_REPO = "chhoumann/t3-pstack"`, `plugins/pstack`, `t3-pstack-models.md`, `.t3-pstack-install.json`.
   - All tooling runs on **Node 20+** (`node v26.5.0` verified); no Bun or custom runtime added.

## 3. Licensing Obligations & Attribution

All upstream dependencies are **MIT-licensed**:
- `cursor/plugins/pstack` (`eb55343ae3a4756eb49fee9367d1e870992414b4`) — © 2026 Lauren Tan (MIT)
- `cursor/plugins/cursor-team-kit` (`eb55343ae3a4756eb49fee9367d1e870992414b4`) — © 2026 Cursor (MIT)
- `cursor/plugins/thermos` (`eb55343ae3a4756eb49fee9367d1e870992414b4`) — © 2026 Cursor (MIT)
- `michael-denyer/pstack-claude` — © 2026 Michael Denyer (MIT)
- `sergchil/jutsu` (`da9442422c72cc99442c1ce3500d2f2485234a31`) — © 2026 Sergey Chilingaryan (MIT)
- `chhoumann/t3-pstack` (`a3647e53ad32e4139d4a26ecaba31624118889af`, `v2.9.1`) — © 2026 Christian Bager Bach Houmann (MIT)
- `t3dotgg/tstack` (`11e37a74d0a6868c121cd0910ab2b3bd9873b92a`) — MIT

### Mandatory Legal Requirements
1. Preserve all upstream `LICENSE*` files (`LICENSE`, `LICENSE-cursor-team-kit`, `LICENSE-thermos`, `vendor/tstack/LICENSE`).
2. Create a root `THIRD_PARTY_NOTICES.md` listing every upstream repository, pinned commit SHA, copyright notice, license, and exact file scope.
3. Clearly distinguish PES-authored files/overlays from third-party code; never imply third-party skills or tools were originally authored by PES.

## 4. Upstream Sync Mechanism

- Keep `upstream.lock.yaml` as the authoritative pin manifest.
- Keep PES-specific rebranding (`t3-pstack` -> `pes`, `poteto-mode` -> `pes-mode`, `setup-pstack` -> `pes-setup`, `poteto-help` -> `pes-help`, `poteto-agent` -> `pes-agent`) and policy defaults (`max_active_workers: 1`, `no-merge`) in a declarative substitution/overlay script (Node `.mjs`, zero external deps) so future `chhoumann/t3-pstack` and `t3dotgg/tstack` updates can be pulled, diffed, re-transformed, and verified without manual search-and-replace drift.

## 5. Compatibility Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Broken relative links or `worker.md` / `t3-sheet.mjs` paths after renaming | Child delegates or hooks fail to load skills/sheets | Add a deterministic Node validation check verifying every `../<skill>/` link, `SKILL.md` frontmatter `name`, `hooks`, and `agents/` path resolves |
| Global collision with already-installed `t3-pstack` (`2.9.1`) | Duplicate skills (`tdd`, `interrogate`, `arena`, etc.) across Codex & Antigravity | Uninstall/archive `t3-pstack` and migrate `~/.config/t3-pstack/models.md` -> `~/.config/pes/models.md` with a timestamped backup before global `pes` install |
| Stale `GEMINI.md` / `AGENTS.md` references to `t3-pstack` or `poteto-mode` | Coordinator loads wrong config path | Update both files atomically during global migration |
| OpenCode does not auto-load `plugins/pes/` | OpenCode misses `pes` skills | Keep symlinks in `~/.config/opencode/skills/` and preserve explicit-path rule in `config/policy.md` |

## 6. Acceptance Criteria

1. **Zero stale branding** on user-facing surfaces (`pes`, `pes-mode`, `pes-setup`, `pes-help`, `pes-agent`, `~/.config/pes/models.md`), while preserving all third-party copyright notices and `THIRD_PARTY_NOTICES.md`.
2. **Link & manifest integrity**: Automated Node check passes with zero broken skill links, missing scripts, or mismatched `SKILL.md` names.
3. **Isolated `HOME` test (`env -i`)**: Fresh install, idempotent repeat install, `models.md` validation, `doctor` (`exit 0`), and rollback all pass without touching real `$HOME`.
4. **Live T3 Code sequential delegation**: Antigravity, Codex, and OpenCode each execute a delegated task using `pes` paths and `config/policy.md` (`max_active_workers: 1`, `PR_READY`).
5. **Global migration (only after 1–4 pass)**: Timestamped backup of current `t3-pstack` state, clean install of `pes`, `doctor` passes (`0` failures, `0` warnings), and rollback verified.
