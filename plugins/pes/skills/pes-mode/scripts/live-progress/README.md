# Live progress helper

PES retains one authoritative plan: the native task list when available, otherwise its existing `.audit/<task-slug>.todo.md`. This helper accepts an ephemeral projection of that plan and the evidence already recorded in the session or audit trail. It does not read native tools itself, verify evidence, publish messages, schedule a timer, or persist task state. The agent must faithfully project the latest plan and publish the returned text through its host's intermediate assistant-message channel. Native task updates and publication remain instruction-driven.

Run `node <pes-mode>/scripts/live-progress/progress.mjs` with JSON on stdin. The input has this shape:

```json
{
  "snapshot": {
    "phase": "Implementation",
    "tasks": [
      {"id": "1", "name": "Implement login", "status": "completed", "verification": "passed", "evidence": "login integration test passed"},
      {"id": "2", "name": "Test sessions", "status": "implemented"},
      {"id": "3", "name": "Review", "status": "pending"}
    ],
    "gates": [{"name": "final verification", "status": "pending"}],
    "blockers": []
  },
  "previous": null,
  "significant": true
}
```

Task statuses are `pending`, `in_progress`, `implemented`, and `completed`. A completed task needs `verification: "passed"` or `"not_required"` and a concrete `evidence` reference, including the reason when verification is not applicable. Gates use `pending`, `failed`, or `passed`; a passed gate needs evidence. Include every applicable final gate. If none is known, an otherwise complete plan has no percentage. The helper checks the presence of evidence, not its truth: the agent must inspect the real result before updating the plan or snapshot. Failed or invalidated checks reopen affected work. Use stable task IDs and include newly discovered work in the next snapshot.

The output is JSON with `emit`, `message`, and `cursor`. If `emit` is true, send `message` as an intermediate assistant message, then retain the returned cursor for the next call as `previous`. Never advance the cursor for output that was not published. A significant event bypasses the two-minute minimum for changed messages; identical messages are suppressed. A non-significant change is eligible after two minutes at the next opportunity. There is no clock-driven execution. `now` may be supplied in milliseconds for deterministic tests; otherwise the helper reads the clock. Do not persist the snapshot as another task store.

The published `message` is a Markdown status block: a heading line, a blank line, then six list items for the phase, completed work, current work, remaining work, verification gates, and blockers. Keep it short enough to render as one block in a transcript. For example:

```text
PES Progress — 50% (2/4 tasks verified)

- Phase: Implementation
- Completed: Implement login, Test sessions
- Current: Update README
- Remaining: Independent review
- Verification: final verification (pending)
- Blockers: None
```

The message is plain Markdown: no trailing newline, no bold markers, and no code fence of its own.

For the existing Markdown fallback, pass `{"planFile":".audit/<task-slug>.todo.md", "previous":null, "significant":true}` instead of `snapshot`. You may pass the checklist text as `markdown` instead. Each task is a top-level checkbox, with `[ ]` pending, `[-]` or `[>]` in progress, `[~]` implemented but unverified, or `[x]` / `[X]` complete. A completed checkbox must end in `<!-- evidence: ... -->`. Optional lines `Phase: ...`, `Blocker: ...`, and `Verification: name | pending`, `Verification: name | failed`, or `Verification: name | passed | evidence` record the current phase, open blockers and gates in the same checklist. Omit resolved blockers and update the gate in place. For example:

```markdown
Phase: Verification
- [x] Implement login <!-- evidence: login integration test passed -->
- [~] Test sessions
- [ ] Review
Verification: final verification | pending
Blocker: test environment unavailable
```

Preserve the current checklist or native-plan reference, verification evidence, and last published cursor in the existing resume note or audit trail when handing off. If recovery cannot establish the current plan or evidence, report that progress is unknown. Cursor loss can cause a repeated update, but must not change task state.

T3 records intermediate assistant messages and Codex task-list events during an active turn. Its Zen display setting hides intermediate messages. Other provider and standalone host behavior depends on their runtime and settings; validate the chosen output channel there. No PES hook can guarantee updates during uninterrupted reasoning or a blocking tool call.
