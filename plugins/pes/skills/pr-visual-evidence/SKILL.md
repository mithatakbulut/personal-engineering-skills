---
name: pr-visual-evidence
description: "Capture and publish real before/after screenshots, short recordings, terminal output, API traces, or benchmark results for a PES-generated pull request. Use when opening or updating a PR with a user-visible, CLI, API, performance, or behavior-changing diff, or when a reviewer asks for proof the change works."
---

# PR visual evidence

A PES PR carries the smallest real artifact that lets a reviewer see the change work without launching the app themselves. Screenshots show state. Recordings show interaction. Terminal and API captures show behavior that has no pixels. Functional checks still decide whether the change is correct; evidence only makes those checks inspectable.

Use this skill during `pes-mode` work that changes existing user-visible behavior, adds a user-facing feature, or fixes a visual, CLI, API, or performance defect. Open an internal refactor, docs change, or config-only change without media when it has no visual surface.

## 1. Select the evidence

Choose the row that matches the change. When a change spans rows, keep the smallest set that proves the user-visible behavior.

| Change | Evidence |
|---|---|
| UI redesign | Before and after screenshots from the same viewport, theme, data, and flow |
| Visual bug fix | The original broken state and the corrected state |
| New user-facing feature | After screenshots, plus a short recording when interaction matters |
| Animation or transition | Recording or GIF that shows the motion end to end |
| Mobile app | Simulator screenshots, or a simulator recording for interaction |
| Desktop app | Application screenshots, or a recording for interaction |
| CLI or TUI | Real terminal output, or a short terminal recording |
| Backend or API | Actual request, response, and the check that proves the side effect |
| Performance | Comparable before and after benchmark results |
| Internal refactor | Regression and verification results only; no screenshot theatre |
| Docs or config | The relevant validation output; no visual artifact |
| Library or framework | Test and behavior results, plus a focused example only when it clarifies behavior |

The helper encodes the same table:

```sh
node <skill>/scripts/evidence.mjs plan --change ui-redesign
node <skill>/scripts/evidence.mjs plan --paths src/components/Button.tsx src/styles/button.css
```

Pass `--change` when the intent is known. Use `--paths` only as a hint when it is not; mixed diffs need a judgment call.

Do not capture a screenshot for a change with no visual surface. A blank or decorative image is worse than an honest text result.

## 2. Capture the baseline before implementation

For existing behavior, the before state is part of the task, not a PR-stage reconstruction.

1. Before editing, trace enough of the app to run the affected user flow.
2. Record the base commit: `git rev-parse HEAD`.
3. Create the evidence directory outside the repository. Keep it private and out of git.
4. Drive the unmodified app on that base commit through the project's verification surface and capture the before artifact.
5. Keep the baseline file unchanged for the rest of the task. Never regenerate it from the implementation under review.

```sh
EVIDENCE="${XDG_STATE_HOME:-$HOME/.local/state}/pes/evidence/$(basename "$(git rev-parse --show-toplevel)")/$(git branch --show-current | tr '/' '-')"
node <skill>/scripts/evidence.mjs init --dir "$EVIDENCE" --base "$(git rev-parse HEAD)" --change ui-redesign
```

If implementation already started and the baseline was missed, recover it from a detached worktree at the base commit and run the same flow there. If the base no longer builds or its data is unavailable, say so and mark the comparison incomplete. A new feature has no previous state: pass `--baseline-na` and say so in the PR.

## 3. Capture on the real surface

Reuse the project's existing verification skill and harness before inventing anything:

- The project-local `verify-*` skill, its launch and doctor steps, its feature map, and its fixtures.
- Playwright or Cypress specs and their existing auth stubs.
- T3 Code's `preview_*` tools for web UIs and `device_*` tools for simulators, when the host provides them.
- Browser or CDP automation for web and Electron.
- Simulator recording, desktop automation, PTY or terminal capture, and plain HTTP for services.

Capture only the states that prove the change: the default state, the affected interaction, the edge state named in the issue, and a narrow viewport when responsive behavior changed. Skip loading spinners, setup steps, cookie banners, dev overlays, and unrelated interactions.

The artifact is real application output, not a mockup, illustration, or re-created screenshot. If the harness cannot capture a video, use the best honest evidence available and say which capability was missing.

See [`references/playwright-capture.md`](references/playwright-capture.md) for a concrete Playwright template and the detached-worktree baseline flow.

## 4. Build the manifest

Add each artifact to the evidence manifest. The manifest ties every file to the base and candidate commit and stores its hash, kind, role, and privacy state.

```sh
node <skill>/scripts/evidence.mjs add --dir "$EVIDENCE" --file before.png --kind screenshot --role before --label "Before"
node <skill>/scripts/evidence.mjs candidate --dir "$EVIDENCE" --sha "$(git rev-parse HEAD)"
node <skill>/scripts/evidence.mjs add --dir "$EVIDENCE" --file demo.webm --kind recording --role demo --label "Demo"
node <skill>/scripts/evidence.mjs note --dir "$EVIDENCE" --label "Authentication flow" --result PASS
node <skill>/scripts/evidence.mjs check --dir "$EVIDENCE" --require-privacy
```

A text artifact can be stored inline with `--text` or read from a file with `--file`. Use text for API request and response pairs, benchmark tables, and terminal output that reads better than a picture.

`check` rejects a missing or empty file, a hash mismatch, a structurally invalid image or video, a candidate mismatch, and a visual change with no before or after artifact. It does not prove the artifact came from the recorded commit; confirm the base is an ancestor of the candidate with `git merge-base --is-ancestor <base> <candidate>` when provenance matters. Run `check` before publishing and again after any recapture. Stale evidence is a failure, not a warning.

Setting a new candidate removes that candidate's artifacts and verification results, keeps baseline artifacts captured before implementation, and clears the privacy approval. Recapture and re-review before publishing again.

## 5. Protect privacy

Before publishing, look at every image and recording and read every text artifact. Confirm it has no credentials, tokens, private keys, customer data, personal information, unrelated tabs, notifications, or desktop content. Use synthetic fixtures and test accounts.

The helper flags secret-like text and email addresses, but it cannot inspect the inside of an image. A clean scan is not a privacy review. Mark the manifest reviewed only after a person or the agent has actually looked. Adding, replacing, or changing an artifact or a verification result invalidates that approval; review the new content before publishing:

```sh
node <skill>/scripts/evidence.mjs review --dir "$EVIDENCE" --reviewer "agent: visual check"
```

Remove an unsafe artifact instead of uploading it. If an artifact is skipped, say why in the PR.

## 6. Publish in the pull request

Run `opening-a-pr` first, then publish evidence into the PR body. The publisher preserves the rest of the description, replaces its own previous section instead of appending a duplicate, and verifies that GitHub returned real attachment URLs.

```sh
node <skill>/scripts/evidence.mjs capabilities
node <skill>/scripts/evidence.mjs publish --dir "$EVIDENCE" --repo owner/repository --pr 123
```

Publication requires GitHub CLI 2.99 or newer for `--attach`, an authenticated session with repository write access, and a PR head equal to the manifest candidate. The helper attaches images and videos to GitHub's native attachment store. It never commits media to the repository or uses an external storage service. Text artifacts stay inline in the body.

After publishing, read the PR body from GitHub and confirm each image renders and each recording plays. A successful local command is not proof that the upload landed.

When native attachment is unavailable:

- Publish the text portion with `--text-only` and state the limitation in the PR.
- Or ask the user to upgrade `gh` and retry.
- Never invent an attachment URL, claim a recording exists, or mark visual verification PASS when nothing was published.

## 7. Keep functional verification separate

Evidence is not a test result. Keep the real checks in `## Verification` and keep publication state in the manifest. Do not turn a screenshot into a PASS for authentication, data integrity, or side effects. When new commits change verified behavior, update the candidate, recapture the affected artifacts, rerun the checks, and republish before `PR_READY`.

The publisher refuses a candidate that differs from the PR head. That guard prevents publishing evidence captured from an older commit.

## 8. Failure handling

- **No supported capture surface:** use terminal or API output, report the missing capability, and do not claim visual verification.
- **Baseline missed or unavailable:** recover from the base commit when feasible; otherwise disclose the incomplete comparison.
- **Upload partially fails:** the helper removes failed references and reports which artifacts did not upload. Do not describe those artifacts as published.
- **Upload completely fails:** the helper restores the previous body and exits non-zero.
- **Repository is private:** GitHub attachment URLs remain scoped to users with repository access.
- **The PR is from a fork:** the uploader needs write access to the target repository.
- **The artifact is too large:** shrink or shorten it, or keep the text result. Do not bypass the limit.
