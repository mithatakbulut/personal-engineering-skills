---
name: principle-validate-before-building
description: "Apply before implementation when the task carries material product, UX, or user-flow uncertainty. Build a disposable visual or interactive prototype in the project's existing design language with mock data, present it, and wait for explicit human approval before production code. Skip clear requirements and routine bug fixes, refactors, infrastructure changes, and backend optimizations."
disable-model-invocation: true
---

# Validate Before Building

Implementation is the wrong first move when nobody has agreed what the experience should be. Build the smallest disposable thing that lets the human judge the direction, then stop.

## Trigger

Before implementation, assess the task. Prototype when the task has **material uncertainty** about at least one of these, and the answer would change what you build:

- **Product**: which capability, scope, or tradeoff the feature should offer.
- **UX**: which layout, interaction, density, or feedback the user should get.
- **User flow**: the sequence, entry points, states, or recovery path a user moves through.

"Material" means the wrong choice would force a rewrite, not a style tweak. A new user-facing flow with no precedent, competing directions that both look plausible, or a requirement whose acceptance depends on feel qualifies. UI work with a settled direction does not.

## Skip

- Requirements are clear enough to implement and verify.
- A routine bug fix, refactor, infrastructure change, or backend optimization.
- The uncertainty is purely technical, such as module shape, data model, or algorithm. Use `architect`, `arena`, or the Prototype playbook for that; this principle does not gate it.
- The task only touches UI without changing product direction or user flow.

When in doubt, ask whether a prototype would change the build. If not, proceed.

## Gate

1. Prototype per `../pes-mode/playbooks/prototype.md`: a lightweight visual or interactive prototype that is throwaway and isolated from production source, uses the project's existing design language, and uses mock data. No production code changes, backend implementation, migrations, or new dependencies.
2. Present the proposed experience with the tradeoffs and a recommendation.
3. Wait for an explicit human approval of the direction. Silence, auto-approval, a previous approval for another change, and "continue" without a decision do not count.
4. Record the approval. Only then resume the normal workflow, starting with Feature or the playbook that fits.

**Do not dispatch implementation, edit production source, or start a migration before step 4.** If approval is rejected, revise the prototype or return to planning. The gate applies once per direction, not to every implementation step.

This is the product-direction exception to **Never Block on the Human**. Execution stays autonomous; the direction is the human's call.
