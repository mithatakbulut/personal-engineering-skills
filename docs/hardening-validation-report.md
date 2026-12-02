# PES 0.1.0 — Infrastructure Consolidation & Hardening

**Date:** 2026-12-02
**Scope:** Consolidate PR #1 and PR #2, resolve the remaining infrastructure
audit findings, and establish a reproducible verification path. No new skills,
no product features, no change to the active global installation.
**Baseline:** `main` at `1881081`. `PR #1` `b987a47`. `PR #2` `c0dfdd5`.
**Verified commit:** `1c96b41` (every later commit changes only this report).
**Status of the active global PES installation:** not modified.

---

## 1. Baseline (verified, not assumed)

| Check | Result |
|---|---|
| `node tools/validate-pes.mjs` on `1881081` | PASS — 70 skills, version 0.1.0 |
| `node --test tools/test-hardening.mjs` on `1881081` | 7/7 |
| PR #1 validator + tests on `b987a47` | PASS; 10/10 |
| CI workflows on `1881081` | none (`.github/` absent) |
| Working tree / stashes before work | clean, none |

PR #1 was merged only after that verification (`33346b3`). While this work was
running, PR #3 (`152fb39`, side-chat quick edit) was merged to `main` by another
session (`90d2ec4`). PR #2 was rebased onto that main, not onto `33346b3`, so its
work is preserved rather than reverted.

---

## 2. Findings and root causes

### 2.1 Carried from the two PRs

| Finding | Root cause |
|---|---|
| Attribution was rewritten in place: upstream project names, author names, and URLs were replaced by PES names. | `transformText` did a blanket rename with no provenance guard, and regenerated notices from the same blanket rename. |
| A bundled `tstack` license was missing from the plugin, and notices were not validated. | The sync copied notices but never checked license bytes or notice content. |
| Generated files had stopped matching the transform: `Upstack` had become `Upes`, and `tools/install*.mjs` still named the upstream repository. | The blanket `pstack`→`pes` replacement hit `Upstack`; comment lines naming the distribution repository were not covered. |
| The offline "sync" regression test read already-transformed output and transformed it again. | The test had no pristine upstream input. |
| Session-start policy was preserved as a committed file, not regenerated. | No overlay for `hooks/session-start-context.md`; a clean sync silently dropped the policy. |
| Antigravity updates discarded files a user added or edited between enumeration and the directory swap. | No lock, no re-check immediately before the swap, and `rmSync(old)` deleted the old tree unconditionally. |

### 2.2 Found during this consolidation

| # | Finding | Root cause |
|---|---|---|
| 1 | Fixture repositories with a hand-written `.git/HEAD` were treated as evidence of provenance. | The offline test asserted `HEAD == pinned` against a value it had just written itself. Nothing fetched the commit object. |
| 2 | The documented backup procedure copied provider directories wholesale and could not restore exactly. | No record of which paths existed versus were absent, no payload, no verification, and no automated test. |
| 3 | `doctor` reported a healthy Antigravity or Kiro installation after a managed skill file was corrupted. | It checked the manifest and a few hook files, or only that recorded paths exist. |
| 4 | The Antigravity update had a time-of-check/time-of-use gap: state read → tree swapped. | Two installers could run at once, and a user write in the window was lost with the discarded old tree. |
| 5 | PR #3 edited generated files in place and added two plugin scripts, so a clean sync would have deleted them. | No overlay or preserved-file entry for that work. |
| 6 | An overlay that stopped matching its upstream input silently did nothing. | `String.replace` with no assertion. |
| 7 | Claude Code and Codex keep their plugin cache after uninstall, and the uninstaller said nothing. | The CLI owns the cache; the uninstaller only reported its own steps. |

---

## 3. Conflict resolution decisions

PR #1 and PR #2 changed 16 of the same files with contradictory identity and
transform rules. Each was resolved by ownership, not by taking one side whole.

| Area | Decision |
|---|---|
| Attribution, notices, bundled licenses, `README`s | PR #1. Root and plugin notices are PES-authored; upstream names, URLs, and copyrights stay verbatim. |
| Manifest identity | `PES Maintainers` in `owner.name`, `author.name`, and Codex `interface.developerName`. Upstream authors stay in the notices, `README`s, and license texts. |
| Distribution validator | PR #1's validator (byte-for-byte licenses, notice provenance, manifest paths, link resolution), extended with PR #2's standalone plugin-license checks. |
| Antigravity installer | PR #2's preservation model, reworked for locking and snapshot verification. |
| Session-start policy | PR #2's regeneration from pristine upstream, so a clean sync reproduces it. |
| Pristine upstream fixtures | PR #2, with a `tools/fixtures/README.md` stating they are excerpts and not provenance. |
| Upgrade / rollback procedure | PR #2's privacy constraint plus a new tested `tools/backup.mjs` that records absent paths too. |
| Upstream transform | Merged: PR #1's provenance-guarded rename plus PR #2's hook and policy overlays. |
| Regression tests | Merged and extended: PR #1's release-validation and identity tests, PR #2's upstream and Antigravity tests. |
| PR #3 side-chat feature | Folded into the overlays and preserved files so regeneration keeps it. |
| `plugins/pes/README.md`, `tools/install/antigravity.mjs`, `save-sheet{,test}.mjs` | Declared PES-owned: the sync preserves them byte for byte instead of transforming upstream. |

Manifest identity now reads:

```json
{ "owner": { "name": "PES Maintainers", "url": "https://github.com/mithatakbulut" },
  "description": "PES is a derivative distribution for T3 Code built on pstack, t3-pstack, and selected tstack skills." }
```

---

## 4. Implemented fixes

### 4.1 Genuine pinned upstream verification

`tools/verify-upstream.mjs` (new, network):

1. Reads both pins from `upstream.lock.yaml`.
2. Clones each repository into a disposable directory, fetches the exact SHA,
   checks out the commit, asserts `cat-file -e <sha>^{commit}`, asserts
   `HEAD == pin`, and asserts `git status --porcelain` is empty.
3. Copies the repository into two disposable checkouts and runs the real
   `syncPes()` in each.
4. Runs `tools/validate-pes.mjs` in the regenerated checkout.
5. Compares the two regenerations (determinism) and the regenerated managed
   paths against the committed tree (drift), including file modes.

The offline suite keeps the fixture tests, and the fixture README says plainly
that the stub `HEAD` proves only the pin check and the transform.

### 4.2 Complete rollback semantics

`tools/backup.mjs` (new, offline):

- `create` records every PES-managed path, **including absent ones**, with a
  stable state: absent, file (hash + mode), symlink (target), or tree listing.
  Payload bytes go to a `0700` directory with `0600` files. It copies no
  credentials, session history, authentication file, or unrelated provider
  directory, and it resolves homes with the installer's own `discoverHomes`, so
  `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `KIRO_HOME`, `T3CODE_HOME`, and T3
  instances all resolve the same way.
- `restore` puts back missing and differing files, removes paths the failed
  update created, and preserves anything else. Ownership evidence is the
  install record's hashes where PES writes one (Antigravity, Kiro) and the
  distribution's own bytes where a CLI cache mirrors it; without evidence a
  differing file is kept and named in `preserved`. Directories are never
  walked through a symlink. Extra directories are removed only when empty.
- It re-reads every path after restoring and reports `incomplete` if anything
  still differs.

### 4.3 Antigravity concurrent-modification safety

- A lock file beside the plugin directory, created with `O_EXCL` and a stale
  timeout, serializes installers. A waiting installer re-reads state after it
  acquires the lock, so the second run converges.
- The installer snapshots the whole tree (paths, kinds, hashes, link targets)
  before it reads state, re-checks the snapshot immediately before the swap,
  and checks the moved-aside tree again after the rename.
- On a mismatch it cleans its staging directory and retries, up to three
  attempts, then aborts with the previous installation intact. The old tree is
  deleted only after a successful swap; a failed swap restores it, or names
  where it was preserved.
- Files that appear or change during the window are preserved in place or
  backed up as `*.pes-user-backup`, and reported in the install steps.

### 4.4 Ownership and integrity agreement

- `doctorAntigravity` adds a `files` check that verifies every recorded file
  hash, and the `installed` check requires it, so a corrupted managed file is
  no longer a healthy installation.
- `doctorKiro` compares every recorded file against the plugin the release
  ships, not just whether the path exists.
- `uninstall` refuses to treat a directory or symlink it cannot verify as
  PES-owned, removes only verified links and hash-matching hooks, and now names
  a CLI plugin cache that remains after removal.
- An Antigravity `.pes-install.json` that cannot be parsed or validated is an
  explicit failure: the installer leaves the directory untouched rather than
  guessing what it owns.
- The sync refuses to write a tree in which a required overlay marker is
  missing, so an overlay that stops matching fails loudly.

### 4.5 Continuous integration

`.github/workflows/ci.yml`:

| Job | Matrix | Runs |
|---|---|---|
| `validate` | Ubuntu × Node 20/22, macOS × Node 20 | `validate-pes.mjs`, `test-hardening.mjs` |
| `upstream` | Ubuntu × Node 20 | `verify-upstream.mjs` |

No services, no dependency install, no secrets, `permissions: contents: read`.

---

## 5. Verification

Run in the worktree at the verified commit named at the top of this report.

| Command | Result |
|---|---|
| `node tools/validate-pes.mjs` | PASS — 70 skills, version 0.1.0, zero stale identifiers or broken links |
| `node --test tools/test-hardening.mjs` | **30/30 pass**, 0 failed, 0 skipped |
| `node tools/verify-upstream.mjs` | PASS — `t3-pstack@a3647e53`, `tstack@11e37a74`, both trees clean, two regenerations byte-identical, committed tree reproduced |
| Isolated `install` in a temp `HOME`/`T3CODE_HOME`/`XDG_CONFIG_HOME` | PASS — Claude Code, Codex, Antigravity (`653 managed files`), Kiro (`70 skills`), `failed 0` |
| Second `install` | PASS — `0` changes, idempotent |
| `doctor` | PASS — `failed 0` (one expected warning: no model sheet) |
| `uninstall` | PASS — `failed 0`, plugin copies, registrations, links, and Kiro hook removed; `~/.config/pes/policy.md` preserved |
| `doctor` after uninstall | exit 1, "not installed" |
| `tools/backup.mjs create` / `restore` | 16 paths recorded (1 present, 15 absent), directory `0700`, manifest `0600`, user file created after the backup preserved and reported |

Test inventory (30):

1. P0 Policy: no automatic model fallback or unguarded adaptive effort
2. P1 Sync: transformText applies PES policy to pristine upstream inputs
3. P1 Sync: full regeneration preserves policy overlays, attribution, and standalone licenses
4. Sync renames local skill references and preserves upstream project names and links
5. Sync preserves license references, the icon prompt, and the verdict attribution header
6. Generated files: frozen hook digests match the committed hooks
7. Distribution identity: manifests and notices name PES Maintainers and keep upstream authors
8. Release validation rejects damaged licenses, attribution, and links
9. P0 Uninstall: preserves user config, models.md, custom skills, and non-PES symlinks
10. P0 Uninstall: reports failures when CLI uninstall fails instead of swallowing
11. P0 Install & Uninstall: Kiro roundtrip preserves user skills
12. Doctor: Kiro reports a corrupted managed file instead of a healthy installation
13. P1 Antigravity: version bump preserves and reports local files
14. P1 Antigravity: same-version repair preserves and reports local files
15. P1 Antigravity: legacy repair preserves and reports local files
16. P1 Antigravity: doctor reports a corrupted managed file
17. P1 Antigravity: an invalid install record fails explicitly and changes nothing
18. P1 Antigravity: a file created while the installer runs is preserved
19. P1 Antigravity: a managed file changed while the installer runs is backed up, not lost
20. P1 Antigravity: a concurrent installer waits for the lock instead of racing
21. P1 Antigravity: doctor detects corruption in a legacy copy without a record
22. P0 Rollback: a failed replacement keeps the previous installation and reports where
23. P1 Kiro: a managed file edited during an update is preserved, not lost
24. P0 Rollback: Antigravity preserves prior install on failed build and cleans temp files
25. P0 Rollback: writeAtomic cleans temp file on failure
26. P1 Backup: records present and absent managed paths privately, without credentials
27. P1 Backup: restore undoes a failed update, removes what it added, and keeps user data
28. P2 Backup: restore keeps a file the user changed after the backup and reports it
29. P1 Backup: restore does not follow a symlink out of the managed tree
30. P1 Backup: pesPaths respects provider homes and T3CODE_HOME

**Evidence classes.**
- Mocked/stubbed: the offline sync fixtures (curated upstream excerpts); the
  `kiro-cli` binary used for the isolated install (`install.mjs` only checks
  that it exists; it does not run it).
- Isolated integration: the temp-home install/doctor/uninstall run, the
  concurrent-writer and concurrent-installer tests, and the backup restore
  tests.
- Genuine, live: the pinned upstream fetch and regeneration.
- **Not performed:** live provider runtime verification (no delegated model
  calls were made in this pass), and the two provider CLIs were exercised
  against disposable homes only, not against an account.

---

## 6. GitHub Actions

**Blocked.** During this pass GitHub reported `Actions -> major_outage`. After
the service recovered, the repository still registered no workflow at all
(`actions/workflows` and `actions/runs` both return `total_count: 0`), including
after a fresh push to the pull-request branch. The workflow exists on the
branch, the PR merge commit contains it, and `GET .../actions/workflows/ci.yml`
returns 404, so GitHub has never indexed it. In this repository a workflow that
exists only on a non-default branch is not registered: the first run can only
happen once it reaches `main`.

That makes CI verification a post-merge step, and this pass did not merge:
merging was authorised only after CI was green, and CI cannot run before the
merge. The workflow is committed and ready; it runs on the merge push to
`main`. No CI result is claimed, and `CI_VERIFIED` is `NO`.

---

## 7. Independent review

An independent reviewer inspected the full diff at `7737073`, read the code and
the tests, and reproduced its blocking finding by running it. Two findings were
blocking; both are fixed, with tests.

| Severity | Finding | Resolution |
|---|---|---|
| P0 | A rollback restored managed files but never `.pes-install.json`, then reported success. The update's record stayed over restored files, so `doctor` read a healthy record and reported the restored files as damaged. | `restoreTree` restores the backed-up record and removes one the failed update added; the restore test asserts the record is back to 0.1.0. |
| P1 | The overlay guard covered only `plugins/pes` text. A reflowed upstream anchor could silently drop the installer overlays: uninstall wiring, the Kiro byte-compare doctor, and the two temp-file cleanups. | `REQUIRED_OVERLAYS` now asserts markers in `tools/install.mjs`, `tools/install/antigravity.mjs`, `tools/install/kiro.mjs`, `tools/install/common.mjs`, and `tools/install/sheet.mjs`. |
| P2 | The "failed replacement" test never reached replacement: a read-only parent fails at the lock, so the swap-rollback path was untested. | Replaced with a process that recreates the path after it is moved aside. The test asserts the preserved old tree, its marker file, and the reported path. |
| P2 | A legacy Antigravity copy without an install record could hide a corrupted managed file. | `legacyDamage` compares the copy against the release; covered by a new test. |
| P2 | Kiro's swap re-checked only "foreign" state, so an edit to an existing managed file during the window was deleted with the old tree. | The swap compares a content fingerprint before and after the move and restores the old tree on any change; new test. |
| P2 | `ownedSingle` overwrote a regular `pes-models.md` a user had placed at that path. | It restores only the symlink PES writes; a regular file is preserved and reported. |
| P3 | The CLI's default `--plugin-root` can be the old release after a failed update, so cache files the update wrote may be preserved instead of restored. | Documented under limitations; pass the new release's plugin root when restoring Claude Code or Codex caches. |

No P0 or P1 finding remains open.

---

## 8. Known limitations

1. **Policy is instruction-level.** Serial execution, no model/effort fallback,
   `PR_READY`, and leaf isolation are enforced by hook and skill text and by
   tests over that text, not by a runtime engine in T3 Code.
2. **Cache rollback needs evidence.** Claude Code and Codex plugin caches are
   owned by their CLIs. A rollback restores a differing cache file only when the
   install record or the distribution's own bytes prove the update wrote it;
   otherwise it keeps the file and names it. Pass the new release's
   `--plugin-root` when restoring a cache. `settings.json` and `config.toml` are
   not PES-managed and are deliberately not backed up, so credentials are never
   copied.
3. **Kiro's copy is PES-owned.** A user edit inside `<kiro-home>/pes` is
   restored and the update aborts if it happens during the swap; a pre-existing
   edit makes the copy stale, and the next update replaces it after `doctor`
   reports it. Custom work belongs outside that directory.
4. **Antigravity race window.** The lock and the snapshot shrink the window to
   the rename itself. A writer outside the lock at that instant makes the
   replace fail, which preserves the old tree rather than losing the write.
5. **Overlay coupling.** Upstream prose changes to overlaid files require a
   manual merge; the sync fails rather than silently dropping a policy or an
   installer fix.
6. **No live provider run.** Nothing here proves a delegated model call works
   through the installed distribution.
7. **`watch-pr` needs Bun.** The Bun test suite for `watch-pr` is not run in CI.
8. **CI is unverified.** See Section 6.

---

## 9. Global installation

The active global PES installation was not modified by any command in this
pass. Every test and every integration run used a temporary `HOME`,
`T3CODE_HOME`, `XDG_CONFIG_HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, or
`KIRO_HOME`. `tools/backup.mjs` and the installer only read the real settings
file to discover homes when no overrides are given, and no command in this pass
ran without overrides against a real home. (`~/.config/pes/models.md` and its
`.previous` copy carry a later timestamp from the session that shipped the
side-chat save helper in PR #3, not from this work.)

---

## 10. Readiness

| Criterion | State |
|---|---|
| `CODE_COMPLETE` | YES |
| `UPSTREAM_REGENERATION_VERIFIED` | YES |
| `INSTALLER_SAFETY_VERIFIED` | YES |
| `CI_VERIFIED` | NO — workflow not registered on a non-default branch; first run is the post-merge push |
| `PR #2 MERGED` | NO — left open on this branch; merging waits on CI |
| `GLOBAL_UPDATE_READY` | NO — CI is a precondition |
| `GLOBAL_INSTALLATION_UNCHANGED` | YES |
