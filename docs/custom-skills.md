# Custom additions — ranked by observed need

These are candidate additions, not a mandate to implement all of them. First inventory the selected upstream commit and use existing functionality. Every custom skill must have a real gap, a reproducible failure, a minimal change and an evaluation. Do not build a competing master skill if configuration alone suffices.

| Priority | Candidate | Reuse first | Build only if |
|---|---|---|---|
| P0 | Personal profile/policy setup | setup-pstack and native T3 capabilities | Exact role routing, serial mode or no-merge policy cannot be configured cleanly |
| P0 | Issue-to-PR entrypoint | poteto-mode and audited full-stop/PR playbooks | No existing safe issue-driven route matches our desired stop point |
| P0 | Project onboarding | create-verification-skill, existing AGENTS.md | Project setup/verification prerequisites repeatedly need manual explanation |
| P1 | Acceptance contract | upstream task/planning playbooks | Agents miss or reinterpret acceptance criteria; add simple criterion IDs/check mapping |
| P1 | Evidence summary/current-head check | existing verification + CI | Stale or unsupported proof is repeatedly treated as success; add a small check if needed |
| P1 | Skill compliance diagnostics | existing T3 traces and checklists | Missing required review/test stages measurable in events; detect, not claim hard enforcement |
| P1 | Prompt refinement | upstream playbooks/technical writing | Informal user requests repeatedly lose requirements or become ambiguous |
| P2 | Run outcome journal | T3 history, show-me-your-work, existing logs | Useful metrics unavailable from exports or summaries; use simple Markdown/JSONL |
| P2 | Learn from repeated failures | correct, reflect, maintain-verification-skill | Existing correction loop insufficient for real cases |
| P2 | Adaptive cost policy | existing playbook routing | Benchmark proves costly stages often fail to add value |

## Proposed custom skill briefs

### issue-to-pr
Description: Handle a GitHub issue through an evidence-backed ready PR without merging. Read local project policy, choose upstream playbook, load resolved role config, delegate sequentially, verify current head and summarize actual outcome. Must support plan-only and stop on blockers. Never call unrelated merge workflows. Tests: small issue, critical auth issue, missing CI, head change, no duplicate PR after retry. See issue-to-pr.md.

### bootstrap-project
Description: Identify project architecture and test/runtime prerequisites; use upstream verification-skill creation; minimally document existing commands and feature map. Preserve existing instructions and ask before modifying global setup. Test with a web app and a second existing repo with custom instructions. Do not generate a large template of unnecessary docs.

### refine-task (optional)
Description: Turn informal Turkish or English task requests into precise engineering briefs while preserving intent, constraints and uncertainty. Do not silently add features or translate code identifiers. Ask on consequential ambiguity. Output: goal, observations, expected behavior, acceptance checks, non-goals, open questions. Test on real short requests, compare execution outcomes with original prompt. Do not require English when unnecessary; do not assume translation improves intelligence.

### evidence-summary (optional)
Description: Collect actual checks and their candidate identity; use trusted CI where possible. Report unavailable/not-run tests accurately. An editable file is not proof of independent enforcement. Tiny script may compare expected/current Git SHA and check exit status; no signing service, database or custom gate in MVP. Test failing check, old SHA, missing evidence and known-good candidate.

### correct/reflect extension (only if needed)
Use upstream correction flow. For every recurring agent failure, choose fix location in order: remove dangerous state from architecture, encode in type/API, deterministic lint/test/CI, concise project guidance, global skill only for reusable method. Validate before/after on held-out tasks. Track accepted, rejected and reverted changes. Never automatically rewrite all global skills from a single failure.

## Skill style and maintenance

Keep SKILL.md concise, actionable, scoped, with a specific description and trigger conditions. Load detailed reference material on demand. Use concrete output contracts, stop conditions, negative examples and testable instructions; avoid repetitive generic exhortations. Do not duplicate project instructions across skills. Check cross-skill links and invocation syntax. Skill text cannot enforce permissions; rely on actual harness and repository controls. Keep dependencies acyclic or explicitly bounded. All updates reviewed and benchmarked before global promotion.
