# Live progress format acceptance contract

Goal: a PES Progress message renders as a Markdown status block in T3/Codex and stays readable in a plain terminal.

## Public behavior: format() output for any report

- Line 1 is the unchanged heading: `PES Progress — <percent>% (<done>/<total> tasks verified)`, or `PES Progress — <done>/<total> tasks verified` when the percentage is null.
- Line 2 is empty.
- Lines 3 through 8 are exactly, in order:
  - `- Phase: <phase>`
  - `- Completed: <comma list or None>`
  - `- Current: <comma list or None>`
  - `- Remaining: <comma list or None>`
  - `- Verification: <name (status) list or None>`
  - `- Blockers: <comma list or None>`
- Fields are separated by a single newline. The message has no trailing newline, no bold markers, and no code fence.
- Field values keep today's semantics: `None` for an empty value, ` (implemented; verification pending)` appended to an implemented current task, and `name (status)` for each gate.

## Invariants that must not change

- `progress()` input validation, percentage calculation, and returned report object.
- `publication()` result shape `{emit, message, cursor}`, digest over the message, the two-minute threshold, the significant override, and duplicate suppression.
- `markdownSnapshot()` parsing and the standalone stdin and plan-file interface.
- Every existing test except assertions that encode the old single-line message.

## Acceptance checks

1. `node --test plugins/pes/skills/pes-mode/scripts/live-progress/progress.test.mjs` passes, including a new test that asserts the exact eight-line message.
2. `node tools/validate-pes.mjs` passes.
3. `git diff --check` is clean.
4. `before.txt` and `after.txt` in this directory come from the same fixture and the unchanged helper interface; the after message has eight lines with line 2 empty.
5. Dogfood: the same helper emits this plan's PES Progress message.

## Out of scope

The installed plugin cache at `~/.codex/plugins/cache/pes/pes/0.1.0`, merging, auto-merge, and any change to the JSON contract.
