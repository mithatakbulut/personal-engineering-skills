# Real-World Field Evaluation Checklist

Use this lightweight log to evaluate **PES `0.1.0`** (`plugins/pes` + `config/policy.md`) on **actual development tasks** before building any custom skills or extra infrastructure.

## Per-Task Log Template

Copy one block per real task:

```markdown
### Task: <repo / issue or short title> — <YYYY-MM-DD>
- **Entrypoint / Route**: (e.g. `/pes:pes-mode`, `bug-fix`, `feature`, `interrogate`, `babysit`)
- **Coordinator**: `antigravity/gemini-4-hydrogen` (`medium`) | other
- **Workers Dispatched (in order)**:
  1. Role: `<role>` | Target: `<provider/model option>` | `executedModel`: `<value or unknown>` | Outcome: `PASS / FAIL / INTERRUPTED`
- **Adaptive routing**: Flag (`on / off`) | Trigger and rationale | Requested / observed `escalation target:` | Escalation count (`0 / 1+`)
- **Serial Compliance**: `max_active_workers <= 1` maintained? (`yes / no`)
- **Skill Discovery**: Any missing skill, shadowing, or OpenCode path issue? (`none / details`)
- **Verification & Review**:
  - Project checks run: `<command, exit code>`
  - Independent review used? (`yes (interrogate/thermo) / no`)
  - Any stale-evidence or false-pass issue? (`none / details`)
- **PR Outcome**: `PR_READY / DRAFT / BLOCKED / N/A` — Auto-merge prevented? (`yes / N/A`)
- **Observed Friction / Gap**: `<exact symptom, or "none">`
- **Smallest Fix Needed?**: `none (keep as-is) | config/policy tweak | project test/AGENTS.md | upstream issue | candidate custom skill`
```

## Comparing routing policies

Compare an opt-in routing task class against the fixed-routing baseline on the same repository and acceptance contract. Track time to verified PR, review-fix rounds that produced a new head, and cost or quota where the host reports it (record `unknown` otherwise). Do not attribute a difference to routing when effort, review depth, or serial settings also changed; see `config/policy.md`.

## Promotion Criteria for New Custom Skills

Only propose a custom skill or script (e.g., from `docs/custom-skills.md`) if **all** of the following hold:
1. A concrete deficiency was observed in **>= 2 real tasks** (or caused a high-severity failure).
2. Existing `t3-pstack` skills, `tstack` subset, `models.md`, `config/policy.md`, or project-local tests/CI cannot solve it.
3. The proposed addition is minimal, testable, and does not duplicate an existing workflow.
