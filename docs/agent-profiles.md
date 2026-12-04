# Agent profiles and serial execution

## Goal

Choose models by role while letting T3 and the selected port handle actual delegation. No provider proxy, independent session manager or fixed six-agent pipeline. Preferences may change without changing skill logic.

| Role | Responsibility | Initial policy |
|---|---|---|
| Coordinator | Understand issue, route, maintain short task record, stop/PR decision | User-selected model in T3; log actual selection |
| Planner | Examine architecture and risks, define approach | Optional for non-trivial changes; stronger reasoning |
| Implementer | Write code and focused tests | Cost-effective coding model; sole writer |
| Tester | Additional independent tests for high-risk work | Optional; explicitly assigned write scope if needed |
| Reviewer | Separate context, inspect diff and risks | Independent model/profile where feasible; read-only intent |
| Verifier | Reproduce actual user behavior and gather evidence | Separate context, project verification commands; no code fixes |

Choose exact provider instance, model ID and effort from the installed T3 catalog. Example profile preferences such as Hydrogen Medium as coordinator or an inexpensive Flash variant for implementation are choices to test, not valid hardcoded model IDs. Do not assume effort names are equivalent across providers. For benchmarks lock the same exact provider/model/effort mapping across comparable roles and report differences in which roles get invoked.

## Configuration

Use upstream setup (e.g. `/setup-pstack` as documented by the primary port) to generate its native role mapping. Maintain a separate device-local record for resolved instances if necessary. Do not place API keys or auth tokens in the config. A conceptual policy overlay, not T3 syntax:

```yaml
execution:
  max_active_workers: 1
  allow_silent_fallback: false
  adaptive_routing: false
  max_escalations: 1
  default_stop: pr_ready
  max_review_rounds: 2
  max_repair_rounds: 2
profiles:
  implementer: { provider_instance: REQUIRED, model: REQUIRED, effort: REQUIRED }
  reviewer: { provider_instance: REQUIRED, model: REQUIRED, effort: REQUIRED }
```

The exact config schema belongs to Phase 0. Prefer a single source of truth; omit unsupported options rather than inventing them, and do not silently downgrade in strict runs. Adaptive routing is a separate, off-by-default opt-in that authorizes at most one escalation per task or PR to one explicit target. It never relaxes `max_active_workers: 1`, the no-fallback rule, independent review, exact-head verification, or the no-merge default, and `max_review_rounds`/`max_repair_rounds` still bound the ordinary fix loop.

## T3 native dispatch contract (conceptual)

- Call capability discovery before dispatch. Resolve explicit target and options using the live tool schema; validate provider instance, model, supported runtime modes, effort and auth availability.
- Send a small brief: goal, acceptance criteria, repo/worktree identity, base/candidate SHA, permitted files/tools, relevant paths and skill paths, prior findings and expected output. Do not forward secrets or unnecessary full chat history.
- Use a supported waiting path and a stable request key if available. Coordinator stays idle while a worker executes; no new worker until previous worker and its descendants are terminal. A wait timeout means status unknown until inspected, not permission to start a duplicate. If interrupted, inspect existing thread/task state before resuming.
- No nested fan-out, panels, arena/swarm or background PR watcher that triggers additional active workers during strict benchmark runs. For normal use allow concurrency only if explicitly chosen later. A prompt can request serial execution but cannot prove it; count actual overlapping runs from traces.
- Reconcile returned model and observed effective effort, if reported. Distinguish requested/accepted/observed and unknown. Strict benchmark comparisons with unverifiable effort are flagged as such, not passed by assumption. Stop and ask on unavailable profile unless operator authorizes a recorded change.
- Independent review gets a new session; same model family is acceptable if the profile requires it. Fresh context is not proof of independent permissions. Use actual provider permission controls where available.

## Minimal handoff record

Per role: task ID, T3 thread/run ID, start/end timestamps, requested/effective model/options, context inputs, output, artifact identifiers and status. Record retries, approvals and reason codes. Keep summaries compact and redact sensitive data. Do not attempt to capture hidden model reasoning or inspect auth files. Budget by total run, not just each individual agent; record usage when supported, unknown otherwise.

## Smoke acceptance tests

1. Coordinator loads the correct global skill in two projects.
2. Two different explicit child profiles are launched sequentially; traces show no overlap.
3. Unavailable model produces a clear block, not hidden fallback.
4. Timeout/reconnect does not start duplicate writers; pending approval surfaced, not auto-approved.
5. Reviewer does not modify code; verify permission enforcement separately if claimed.
6. Model/effort data source and gaps documented for every supported harness.
