# Upstream research and reuse map

Research date: 2026-12-02. Findings are based on the public README and documentation snapshots linked below, not a complete code audit or local compatibility test. Recheck exact commits and file contents before adopting anything. Local evidence overrides this draft.

## 1. Original pstack — engineering methodology

Source: https://github.com/cursor/plugins/tree/main/pstack

The original package centers on `poteto-mode`, with playbooks that choose a workflow for the task and load relevant principles. Useful areas to reuse instead of recreating: diagnosis, blast-radius analysis, architecture, TDD, adversarial review, decision traces, code cleanup, verification-skill generation/maintenance, skill evaluation, PR opening and recovery. Some playbooks are intentionally parallel or support autonomous merging; these are not defaults for our workflow.

Use pstack as conceptual upstream, not necessarily the direct installer for T3. Cursor-specific mechanics may require adaptation. Check license at the selected revision and keep attribution.

## 2. Candidate T3 ports

Primary candidate (not final selection): https://github.com/mariusflorescu/pstack-t3

Its public README describes native T3 role delegation, `/setup-pstack`, global installation for Claude Code and Codex, role mapping in `~/.config/pstack/pstack-models.md`, `/poteto-mode`, project-local verification skills and PR watching. It documents a T3-native mapping contract and a checker. It also describes panel and fan-out skills, so its defaults must be inspected and adapted for serial execution. The documented install example is `npx skills add mariusflorescu/pstack-t3 -g -a claude-code -a codex`; treat this as reference, not a command to execute unreviewed or unpinned. On Codex the port documents `$name` rather than slash syntax. Verify both in actual T3 sessions. The README does not establish compatibility with every OpenCode or Antigravity session.

Alternative: https://github.com/chhoumann/t3-pstack — indexed description indicates a pstack adaptation with T3 multi-model panels. Direct page fetch was unavailable in this planning session. Do not assert detailed parity or install instructions; inspect locally.

Additional candidate: https://github.com/pmwoz/t3-pstack — indexed description indicates upstream tracking and documented drift. Inspect only if the first candidate fails requirements.

Selection checklist:
- [ ] Pin commit and verify license/notice obligations.
- [ ] Inspect manifest, all shell scripts, external network calls, workflow entrypoints and config defaults.
- [ ] Confirm actual T3 tool names, options and return schemas; inspect T3-NATIVE.md or equivalent and tests.
- [ ] Verify child skill paths and instructions resolve across coordinator/worker harnesses.
- [ ] Test serial review and no-merge override; check that no conflicting native or upstream path bypasses the policy.
- [ ] Assess upstream lag, patch size, tests, update method and operational overhead.
- [ ] Record a decision; choose a single port, not all three.

## 3. tstack — shipping patterns

Source: https://github.com/t3dotgg/tstack (README identifies MIT license; preserve the notice). Its listed skills include:

| Skill | Reuse proposal |
|---|---|
| `full-stop` | Reference for stopping at a merge-ready PR; verify dependency chain and actual no-merge behavior before enabling. |
| `file-pr` | Concise problem-oriented PR descriptions; reuse if pstack PR opener lacks this. |
| `babysit-pr` | Observe CI/review changes, address real findings. Prefer T3-native PR watching if it is adequate. |
| `leaving-pr-comments` | PR-comment style and attribution; install with dependent skills if selected. |
| `council`, `sol-loop` | Reference for independent reviews and bounded disagreement resolution; replace hardcoded role/model assumptions using existing profile config. Serial only by default. |
| `takeover`, `modernize` | Optional later: resume existing PR work and re-evaluate stale branches. |
| `full-send` | Inspect for useful ideas; do not expose an autonomous-merge entrypoint in MVP. |

Important dependency: README indicates `full-stop` relies on `full-send`; `full-send` relies on `sol-loop`, `file-pr` and `babysit-pr`. Avoid blindly installing wrappers with merge side effects. Inspect source and choose either pstack's PR workflow or a minimal audited tstack subset. Do not run both review loops for every issue. Dependencies listed upstream include authenticated `gh` and Python for PR waiting; the pstack port also documents Bun for its PR script.

## 4. T3 Code — runtime capabilities

Primary source: https://github.com/pingdotgg/t3code/blob/main/docs/orchestration-v2/orchestrator-mcp-server.md

Use T3 for provider instances, delegation, thread/worktree lifecycle, task state, and any supported PR watching. Capability discovery precedes explicit target selection. Wait timeout does not imply cancellation; inspect status before dispatching again. Worktree binding belongs to T3 thread launch, not a mere git command in the child prompt. Some documentation snapshots differ in target option fields; the actual live schema is authoritative. Do not hardcode effort keys or assume a requested runtime mode is supported. Never expose session credentials.

## 5. What we will own

Small personal overlay only: entrypoint composition if needed, role preferences, serial/budget policy, local onboarding glue, evidence template, skill improvement protocol and independent evaluations. First look for equivalent upstream functions. No duplicated agent manager. Track gaps with observed examples, source paths, reproduction, smallest fix and tests. See custom-skills.md.

## 6. Upgrade discipline

Pin and record source SHA, path, selected skill names, dependencies, license and local patches in a manifest. Review upstream diffs and transitive script changes before installation. Run skill discovery smoke tests, delegation tests and small held-out eval before promoting. Use local overlays instead of editing installed copies; upstream general fixes when appropriate. Roll back to prior pinned version if regression occurs. Do not use an unpinned auto-update during experiments.
