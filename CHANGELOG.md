# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before 1.0, minor versions may change behavior.

## [0.3.0] - Unreleased

Workflow alignment and continuous learning, from mining a month of real multi-project agent work (1,357 threads) and consolidating what the tooling already did well.

### Added

- `babysit-pr` merge-authorized mode: merge/deploy/live-smoke only for PR(s) the user named with explicit in-thread authorization, bound to repo + PR + head SHA (any later push invalidates it), quoted in the first reply. Default stop-at-`PR_READY` unchanged.
- Continuous workflow learning loop: `tools/learn-scan.mjs` extracts sanitized digests of new/changed threads locally (composite cursor `(updated_at, thread_id)`, oldest-first, advances only over written digests; active threads deferred unconsumed; no model calls), `tools/learn-queue.mjs` persists proposals with evidence, confidence, frequency + denominator, overlap, benefit, success metric, lifecycle status, implementation commit, and append-only evaluations. `automate-me` and `reflect` record into the queue; nothing auto-edits instructions, resumes interrupted runs, or transmits digests.
- `tools/preflight.mjs`: report-only ambient inventory (disk, worktrees/branch/dirty, GitHub auth, toolchain) so agents check before asking.
- `tools/scan-secrets.mjs`: deterministic secret-shape scan reporting pattern names only.
- `tools/janitor-weekly.sh`: report-only weekly wrapper over the existing worktree audit.
- `arena` advisory variant: read-only jury with generated artifacts and an agreement presentation, no repo writes.
- `session-pickup` continuation-prompt export output.
- New `audit` playbook: quantified findings converted to issues.
- Review-gate waiver path: user-stated waiver scoped to a named PR + head SHA, recorded verbatim in the PR body; never auto-waived.

### Changed

- `pes-mode`: discuss/execute/steer mode naming at entry; generalization sweep before declaring done; status/ETA derived from primary sources; UI evidence attached on the turn that changes a visible surface.

### Known limitations

- Executed-model and token-usage telemetry on delegated runs remains a T3 upstream gap (#54063 filed); effectiveness metrics use thread-outcome markers until then.
- The learning loop's inference step is remote model inference inside the operator's own authorized T3 sessions, never local; the scanner fails closed without an explicit project/provider authorization config.
- The Codex marketplace pin expects a `v0.3.0` tag. Create the tag before announcing the release.

## [0.2.0] - Unreleased


Initial public release.

### Added

- `pes-mode`, a task router that selects one of 22 playbooks and loads supporting skills on demand. Simple requests stay lightweight and explicit invocations take precedence.
- 74 bundled skills: 49 task skills for planning, implementation, debugging, review, verification, PR work, browser actions, and coordination, plus 25 engineering principles.
- `deliberate`, an opt-in read-only multi-model deliberation: blind independent reasoning, anonymous cross-critique, rebuttal and revision, bounded convergence, and an evidence-weighted decision record with claim ledger, dissent, and handoff. Per-run model, effort, and `--rounds` overrides resolve against the live catalog with no silent substitution and never rewrite the model sheet.
- `principle-validate-before-building`, a conditional gate that prototypes material product, UX, or user-flow uncertainty with mock data and waits for explicit approval before implementation. Clear requirements, routine fixes, refactors, infrastructure changes, and backend optimizations skip it.
- Role-based model routing through a machine-local sheet at `~/.config/pes/models.md`, with provider-specific reasoning options, no silent fallback, and `inherit-parent` support.
- Opt-in adaptive model routing: off by default, one bounded escalation per task or PR to one validated target, with no effect on effort, fallback, review, or merge policy.
- Independent review through `interrogate` and the thermo-nuclear reviewers, with findings proven by a run.
- Evidence-based verification and `pr-visual-evidence`, which publishes real before/after screenshots, recordings, terminal or API output, and benchmark results through GitHub's attachment store without committing media.
- `supervised-browser`, which prepares consequential live-service browser actions and requires explicit approval before the write.
- Live progress reporting from the authoritative plan, through the native task list or an uncommitted `.audit/` checklist.
- An installer for Claude Code, Codex, Antigravity, and Kiro, with `install`, `update`, `doctor`, and `uninstall`, per-home discovery, convergent repair, atomic writes, and home locks.
- Backup and restore for PES-managed paths, with credential sanitization and explicit `EXACT_RESTORED`, `PARTIAL_PRESERVED`, `FAILED`, and `DRY_RUN` results.
- A `package.json` and executable entry point so `npx -y github:mithatakbulut/personal-engineering-skills install` resolves the installer.
- Deterministic regeneration from pinned upstream commits, with preserved PES-owned files, required overlay text, and a network drift check.
- A change-aware CI pipeline with a single `CI required` merge gate, pinned actions, read-only permissions, and platform suites for macOS and Windows.
- Contributor and security documentation, issue templates, and a skill and playbook catalog.

### Security

- No server and no telemetry.
- The installer does not read provider credentials and writes only PES-owned paths.
- Backups replace credential-shaped keys and values with markers.
- CI uses read-only repository permissions, does not persist credentials, and exposes no repository secrets to fork pull requests.

### Known limitations

- Serial execution, read-only review, approval gates, no-fallback routing, and no-merge delivery are instruction-based policies, not a deterministic sandbox.
- Automatic activation is limited to Claude Code, Codex, Antigravity, and Kiro inside T3 Code sessions. OpenCode requires explicit skill paths.
- `executedModel` is reported on Codex and is unknown on Antigravity and OpenCode. Accepted reasoning options are echoed by T3, not independently attested.
- Live provider behavior has not been re-verified for this release; structural, installer, and regeneration checks are the recorded evidence.
- Branch protection, secret scanning, push protection, and private vulnerability reporting require owner action after the repository becomes public.
- The Codex marketplace pin expects a `v0.2.0` tag. Create the tag before announcing the release.

