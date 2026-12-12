# Skills and playbooks

PES bundles **74 skills**: 49 task skills and 25 engineering principles. `pes-mode` selects among **22 playbooks** and loads supporting skills only when a step needs them. Twenty playbooks are selectable by default; `Shipping` and `Autopilot-full` require explicit, per-PR merge authorization.

## Invocation

The skill name is the directory under `plugins/pes/skills/`. Invocation differs by host:

| Host | Syntax | Example |
|---|---|---|
| Claude Code | `/pes:<name>` | `/pes:interrogate` |
| Codex | `$pes:<name>` | `$pes:interrogate` |
| Antigravity, Kiro | `/<name>` | `/interrogate` |
| OpenCode | Absolute `SKILL.md` path in the brief | `plugins/pes/skills/interrogate/SKILL.md` |

You normally invoke `pes-mode` and let it choose the rest. Naming a skill directly is useful when you want more or less of a specific step. The `principle-*` skills are internal: `pes-mode` reads the ones it applies and cites them, and you rarely invoke one yourself.

## Task skills

### Start, plan, and understand

| Skill | What it does | Use it when |
|---|---|---|
| [`pes-mode`](../plugins/pes/skills/pes-mode/SKILL.md) | Selects a playbook, owns the plan and dispatch, and enforces the workflow defaults | Any non-trivial engineering task |
| [`pes-setup`](../plugins/pes/skills/pes-setup/SKILL.md) | Detects available providers and models and writes the role sheet | First setup, a budget change, or a model reassignment |
| [`pes-help`](../plugins/pes/skills/pes-help/SKILL.md) | Answers questions about PES and points to the right skill or guide | "Which skill should I use for this?" |
| [`architect`](../plugins/pes/skills/architect/SKILL.md) | Settles types, signatures, and module shape before implementation | A change crosses a function or package boundary |
| [`figure-it-out`](../plugins/pes/skills/figure-it-out/SKILL.md) | Designs an auditable run for work no narrower playbook fits | Large migration, multi-part change, or unattended work |
| [`in-your-own-words`](../plugins/pes/skills/in-your-own-words/SKILL.md) | Restates the goal and the problem before work starts | You want the agent to prove it understood the request |
| [`sharpen`](../plugins/pes/skills/sharpen/SKILL.md) | Rewrites a prompt deeper, not bigger | A request is vague but the task matters |
| [`reframe`](../plugins/pes/skills/reframe/SKILL.md) | Teaches the expert vocabulary for what you are building and rewrites the description | You lack the words for the domain or design |
| [`how`](../plugins/pes/skills/how/SKILL.md) | Explains how code works and where new code belongs | "How does this work?", "Where should this live?" |
| [`why`](../plugins/pes/skills/why/SKILL.md) | Explains design rationale and where a number came from | "Why is it shaped this way?" |
| [`teach`](../plugins/pes/skills/teach/SKILL.md) | Combines `how` and `why` into a plain explanation | "Help me really understand this" |
| [`blast-radius`](../plugins/pes/skills/blast-radius/SKILL.md) | Finds what a change could break outside the diff and proves the safety fact | Reviewing a small diff you do not trust |
| [`recall`](../plugins/pes/skills/recall/SKILL.md) | Reconstructs recent working context into a current-state brief | Resuming work after time away |
| [`ketchup`](../plugins/pes/skills/ketchup/SKILL.md) | Summarizes what changed in this chat since your last message and what waits on you | Returning to a long thread |
| [`ketchup-video`](../plugins/pes/skills/ketchup-video/SKILL.md) | Delivers the same catch-up as a short subtitled slide video | You want a visual recap |

### Implement and fix

| Skill | What it does | Use it when |
|---|---|---|
| [`tdd`](../plugins/pes/skills/tdd/SKILL.md) | Writes a failing test first, then the smallest fix | You asked for TDD or a bug has a cheap local reproduction |
| [`correct`](../plugins/pes/skills/correct/SKILL.md) | Turns a recurring agent mistake into a structural prevention | The same correction keeps coming back |
| [`deslop`](../plugins/pes/skills/deslop/SKILL.md) | Removes AI-generated code slop and cleans style | Before committing or opening a PR |
| [`typescript-best-practices`](../plugins/pes/skills/typescript-best-practices/SKILL.md) | Applies TypeScript rules to `.ts` and `.tsx` work | Editing a TypeScript codebase |
| [`unslop`](../plugins/pes/skills/unslop/SKILL.md) | Cuts AI tells from writing | Prose, docs, or messages sound generated |

### Review and write

| Skill | What it does | Use it when |
|---|---|---|
| [`interrogate`](../plugins/pes/skills/interrogate/SKILL.md) | Has independent models attack a diff and keeps findings proven by a run | You want adversarial review before merge |
| [`thermo-nuclear-review`](../plugins/pes/skills/thermo-nuclear-review/SKILL.md) | Audits correctness, security, breaking changes, and developer-experience regressions | A branch or PR needs a deep review |
| [`thermo-nuclear-code-quality-review`](../plugins/pes/skills/thermo-nuclear-code-quality-review/SKILL.md) | Strict maintainability review of abstractions and file growth | Code quality is the concern |
| [`thermos`](../plugins/pes/skills/thermos/SKILL.md) | Runs both thermal reviewers and synthesizes the findings | You want both audits in one pass |
| [`no-comments`](../plugins/pes/skills/no-comments/SKILL.md) | Spawns Comment Sicko to strip comments before review | Comments may be stale or explain the wrong thing |
| [`technical-writing`](../plugins/pes/skills/technical-writing/SKILL.md) | Applies a layered documentation standard | Writing docs, an RFC, a README, a PR body, or a commit message |

### Verify and measure

| Skill | What it does | Use it when |
|---|---|---|
| [`create-verification-skill`](../plugins/pes/skills/create-verification-skill/SKILL.md) | Builds a project-local skill that drives the app like a user | A repository has no scripted behavioral check |
| [`maintain-verification-skill`](../plugins/pes/skills/maintain-verification-skill/SKILL.md) | Reconciles a verification skill and feature map with the code | The app changed since the skill was written |
| [`create-formal-verification-skill`](../plugins/pes/skills/create-formal-verification-skill/SKILL.md) | Builds a project-local model-checking or proof workflow | A race, invariant, or parser needs more than tests |
| [`maintain-formal-verification-skill`](../plugins/pes/skills/maintain-formal-verification-skill/SKILL.md) | Updates a formal model after the verified code changes | A model or proof may have drifted |
| [`statechart`](../plugins/pes/skills/statechart/SKILL.md) | Checks TLA+ or Lean and draws Mermaid charts, bug paths, and proof gaps | You need to see the state space or proof structure |
| [`benchmark-checklist`](../plugins/pes/skills/benchmark-checklist/SKILL.md) | Vets a performance number before it is reported | You measured a speedup or regression |
| [`pr-visual-evidence`](../plugins/pes/skills/pr-visual-evidence/SKILL.md) | Captures and publishes real before/after screenshots, recordings, terminal or API output | A PR changes a user-visible surface |

### GitHub and PR workflow

| Skill | What it does | Use it when |
|---|---|---|
| [`file-pr`](../plugins/pes/skills/file-pr/SKILL.md) | Opens a problem-first pull request with a concise body | Work is ready for review |
| [`get-pr-comments`](../plugins/pes/skills/get-pr-comments/SKILL.md) | Fetches and summarizes review comments | You need the current review state |
| [`leaving-pr-comments`](../plugins/pes/skills/leaving-pr-comments/SKILL.md) | Formats agent-authored PR comments with attribution | An agent is about to comment on GitHub |
| [`babysit-pr`](../plugins/pes/skills/babysit-pr/SKILL.md) | Watches checks and review threads, fixes genuine findings, stops at merge-ready | A PR needs to be driven to `PR_READY` |
| [`fix-ci`](../plugins/pes/skills/fix-ci/SKILL.md) | Finds failing checks, reads logs, and applies focused fixes | CI is red |
| [`fix-merge-conflicts`](../plugins/pes/skills/fix-merge-conflicts/SKILL.md) | Resolves conflicts by preserving both sides' intended behavior, then verifies | Git stops with a conflict |
| [`make-pr-easy-to-review`](../plugins/pes/skills/make-pr-easy-to-review/SKILL.md) | Cleans noisy history and adds reviewer guidance without changing behavior | A PR is too large or hard to follow |
| [`what-did-i-get-done`](../plugins/pes/skills/what-did-i-get-done/SKILL.md) | Summarizes authored commits over a time period | You need a status update |

### Browser and live services

| Skill | What it does | Use it when |
|---|---|---|
| [`supervised-browser`](../plugins/pes/skills/supervised-browser/SKILL.md) | Prepares a live-service browser action and requires approval before a consequential write | A task creates, changes, deletes, or grants access in a live service |

### Coordinate and personalize

| Skill | What it does | Use it when |
|---|---|---|
| [`arena`](../plugins/pes/skills/arena/SKILL.md) | Runs several candidates at one brief and grafts the strongest parts together | One attempt would lock in the wrong shape |
| [`deliberate`](../plugins/pes/skills/deliberate/SKILL.md) | Runs blind independent reasoning, anonymous cross-critique, and rebuttal across models, then synthesizes an evidence-weighted decision record | A contested decision needs independent models to challenge each other before implementation |
| [`swarm`](../plugins/pes/skills/swarm/SKILL.md) | Fans out slices or a race and returns one report | You explicitly want parallel coverage |
| [`automate-me`](../plugins/pes/skills/automate-me/SKILL.md) | Drafts a personal mode skill from your working habits | You want agents to follow how you work |
| [`reflect`](../plugins/pes/skills/reflect/SKILL.md) | Mines a session for durable lessons and routes each to a skill edit | After a run that taught something reusable |
| [`show-me-your-work`](../plugins/pes/skills/show-me-your-work/SKILL.md) | Keeps a decision trail for long or unattended work | A human will review the run afterward |
| [`bro`](../plugins/pes/skills/bro/SKILL.md) | Restates the last message in plain language | A reply was too dense |

## Engineering principles

Each principle is a one-rule skill that `pes-mode` applies and cites. They are loaded on demand, not all at once. The skill name is `principle-` followed by the name in the table.

| Principle | Rule |
|---|---|
| [`laziness-protocol`](../plugins/pes/skills/principle-laziness-protocol/SKILL.md) | Bias toward deletion and the smallest change that solves the problem |
| [`foundational-thinking`](../plugins/pes/skills/principle-foundational-thinking/SKILL.md) | Get core types and data structures right before writing logic |
| [`redesign-from-first-principles`](../plugins/pes/skills/principle-redesign-from-first-principles/SKILL.md) | Integrate a new requirement as if the design had included it from day one |
| [`attack-the-premise`](../plugins/pes/skills/principle-attack-the-premise/SKILL.md) | When fixes that share a premise fail, test the premise directly |
| [`subtract-before-you-add`](../plugins/pes/skills/principle-subtract-before-you-add/SKILL.md) | Remove dead weight before building on the base |
| [`minimize-reader-load`](../plugins/pes/skills/principle-minimize-reader-load/SKILL.md) | Count layers and hidden state; collapse what the reader must trace |
| [`outcome-oriented-execution`](../plugins/pes/skills/principle-outcome-oriented-execution/SKILL.md) | Converge on the target design instead of preserving throwaway states |
| [`experience-first`](../plugins/pes/skills/principle-experience-first/SKILL.md) | Choose user experience over implementation convenience |
| [`validate-before-building`](../plugins/pes/skills/principle-validate-before-building/SKILL.md) | Prototype material product, UX, or user-flow uncertainty and get approval before implementation |
| [`exhaust-the-design-space`](../plugins/pes/skills/principle-exhaust-the-design-space/SKILL.md) | Build competing prototypes before committing to a novel design |
| [`build-the-lever`](../plugins/pes/skills/principle-build-the-lever/SKILL.md) | Build the tool that does or proves the work instead of doing it by hand |
| [`model-the-domain`](../plugins/pes/skills/principle-model-the-domain/SKILL.md) | Encode the domain in a structure instead of scattered conditionals |
| [`boundary-discipline`](../plugins/pes/skills/principle-boundary-discipline/SKILL.md) | Guard at system boundaries and keep business logic pure |
| [`type-system-discipline`](../plugins/pes/skills/principle-type-system-discipline/SKILL.md) | Make illegal states unrepresentable |
| [`make-operations-idempotent`](../plugins/pes/skills/principle-make-operations-idempotent/SKILL.md) | Design commands and retries to converge on the same end state |
| [`migrate-callers-then-delete-legacy-apis`](../plugins/pes/skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md) | Migrate callers and delete the old API in one wave |
| [`separate-before-serializing-shared-state`](../plugins/pes/skills/principle-separate-before-serializing-shared-state/SKILL.md) | Remove shared writers before adding a lock |
| [`prove-it-works`](../plugins/pes/skills/principle-prove-it-works/SKILL.md) | Verify against the real artifact before declaring done |
| [`fix-root-causes`](../plugins/pes/skills/principle-fix-root-causes/SKILL.md) | Fix the first place the system went wrong, not the symptom |
| [`sequence-verifiable-units`](../plugins/pes/skills/principle-sequence-verifiable-units/SKILL.md) | Break multi-step work into units that each end in a check |
| [`test-behavior-not-implementation`](../plugins/pes/skills/principle-test-behavior-not-implementation/SKILL.md) | Assert what users observe, not internals |
| [`explain-the-number`](../plugins/pes/skills/principle-explain-the-number/SKILL.md) | Find what limits a measurement before trusting it |
| [`guard-the-context-window`](../plugins/pes/skills/principle-guard-the-context-window/SKILL.md) | Route bulk to subagents and keep summaries in the main thread |
| [`never-block-on-the-human`](../plugins/pes/skills/principle-never-block-on-the-human/SKILL.md) | Proceed on reversible work; reserve questions for real gates |
| [`encode-lessons-in-structure`](../plugins/pes/skills/principle-encode-lessons-in-structure/SKILL.md) | Encode a repeated instruction as a check, flag, or script |

## Playbooks

Playbooks are step lists inside `pes-mode`, not separate skills. Describing the task selects one; a direct phrase can name one.

| Playbook | Covers | Selected when |
|---|---|---|
| [Investigation](../plugins/pes/skills/pes-mode/playbooks/investigation.md) | Read-only, cited explanation or recommendation | "Why is this failing?", "How does this work?" |
| [Bug fix](../plugins/pes/skills/pes-mode/playbooks/bug-fix.md) | Reproduction, root cause, regression test, fix | A defect with an unknown cause |
| [Perf issue](../plugins/pes/skills/pes-mode/playbooks/perf-issue.md) | Baseline, measurement, fix, re-measurement | A measured performance problem |
| [Hillclimb](../plugins/pes/skills/pes-mode/playbooks/hillclimb.md) | Repeated improvement against one metric | Sustained optimization toward a target |
| [Runtime forensics](../plugins/pes/skills/pes-mode/playbooks/runtime-forensics.md) | Diagnose a live process | A hang, leak, or live failure |
| [Trace forensics](../plugins/pes/skills/pes-mode/playbooks/trace-forensics.md) | Diagnose from an existing capture | A profile or trace already exists |
| [Feature](../plugins/pes/skills/pes-mode/playbooks/feature.md) | Design, implementation, review, verification | New behavior |
| [Refactoring](../plugins/pes/skills/pes-mode/playbooks/refactoring.md) | Structure changes, behavior does not | Cleanup or restructuring |
| [Prototype](../plugins/pes/skills/pes-mode/playbooks/prototype.md) | A throwaway instrument for a design decision | The approach is unresolved |
| [Visual parity](../plugins/pes/skills/pes-mode/playbooks/visual-parity.md) | Pixel-exact equivalence against a baseline | A migration must not change appearance |
| [Authoring a skill](../plugins/pes/skills/pes-mode/playbooks/authoring-a-skill.md) | Write or revise a skill | You are extending PES or a project |
| [Eval](../plugins/pes/skills/pes-mode/playbooks/eval.md) | Blinded experiment design and synthesis | You are testing whether a skill helps |
| [Babysit](../plugins/pes/skills/pes-mode/playbooks/babysit.md) | Drive a PR to merge-ready | "Babysit this PR", "check on PR 123" |
| [Autonomous run](../plugins/pes/skills/pes-mode/playbooks/autonomous-run.md) | Define an exit condition and drive to it | A bounded unattended task |
| [Autopilot-stack](../plugins/pes/skills/pes-mode/playbooks/autopilot-stack.md) | Deliver a PR stack to `PR_READY` without merging | "Autopilot, don't merge" |
| [Autopilot-full](../plugins/pes/skills/pes-mode/playbooks/autopilot-full.md) | Extended autonomous delivery with explicit per-PR merge authorization | You explicitly authorize merges |
| [Shipping](../plugins/pes/skills/pes-mode/playbooks/shipping.md) | Land a verified branch or stack | You explicitly authorize the merge |
| [Session pickup](../plugins/pes/skills/pes-mode/playbooks/session-pickup.md) | Resume a prior thread or branch | "Take over this branch" |
| [Pause safely](../plugins/pes/skills/pes-mode/playbooks/pause-safely.md) | Leave a resumable checkpoint | "Pause safely" |
| [Multi-phase plan](../plugins/pes/skills/pes-mode/playbooks/multi-phase-plan.md) | Produce a checklist, not code | Work spans phases or PRs |
| [Worktree cleanup](../plugins/pes/skills/pes-mode/playbooks/worktree-cleanup.md) | Audit and remove stale worktrees and simulators | Disk or branch cleanup |
| [Opening a PR](../plugins/pes/skills/pes-mode/playbooks/opening-a-pr.md) | Deliver a verified PR | The end of every delivery route |

`Shipping` exists as a playbook but is outside the default delivery boundary: it requires explicit, per-PR merge authorization. PES never selects it on its own.

## Adding your own skills

PES discovers skills the way each host does. To add one that is not part of the distribution, use the harness's skill-authoring flow or `pes-mode`'s authoring playbook. To add a skill to PES itself, read [CONTRIBUTING.md](../CONTRIBUTING.md) first: generated skills and preserved skills follow different paths.
