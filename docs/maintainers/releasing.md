# Releasing

PES ships as a Git repository consumed by `npx` and by the marketplace sources the installer writes. It is not published to the npm registry.

## Version surfaces

One version string must agree everywhere:

| Surface | File |
|---|---|
| Source of truth | `VERSION` |
| Package | `package.json` |
| Plugin manifests | `plugins/pes/.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json` |
| Marketplaces | `.claude-plugin/marketplace.json`, `.agents/plugins/marketplace.json` |
| Codex pin | `v<version>` tag, written by the installer |

`tools/validate-pes.mjs` checks the package version, the marketplace version, and the three plugin manifests against `VERSION`. A version bump without updating a surface fails validation.

Codex pins each home's marketplace to `v<version>`. Create the tag before announcing the release, or Codex installs report a pin warning and `doctor` fails that check.

## Release checklist

Before the first public release, the owner must complete these repository actions. They are not performed by the repository itself.

- [ ] Decide how to address personal paths, a provider profile identifier, and author email addresses in Git history before publication. Removing files from the current tree does not remove them from history. Any history rewrite or force-push requires separate authorization.
- [ ] Inspect the remaining private PR attachments and Actions logs for sensitive information.
- [ ] Make the repository public.
- [ ] Create the tag `v0.1.0` on the reviewed `main` commit and push it.
- [ ] Publish release notes from [CHANGELOG.md](../../CHANGELOG.md), titled `v0.1.0: Initial public release`.
- [ ] Set the repository description: *Structured engineering workflows for AI coding agents — plan, implement, independently review, verify, and deliver software changes.*
- [ ] Set the homepage to `https://mithatakbulut.com/pes`.
- [ ] Add topics: `ai-coding-agents`, `code-review`, `claude-code`, `codex`, `antigravity`, `kiro`, `opencode`, `t3-code`, `developer-tools`, `workflow`.
- [ ] Enable private vulnerability reporting. [SECURITY.md](../../SECURITY.md) depends on it.
- [ ] Enable secret scanning and push protection where the plan offers them.
- [ ] Set Actions permissions to read repository contents by default.
- [ ] Require actions to be pinned to a full-length commit SHA.
- [ ] Require approval before running workflows from outside collaborators.
- [ ] Require the `CI required` status check on `main`.
- [ ] Require a pull request before merging, and disallow force pushes to `main`.

## Release steps

1. Confirm full CI is green on the exact `main` head.
2. Confirm `node tools/verify-upstream.mjs` passes on that head.
3. Update `CHANGELOG.md` and the version surfaces in one pull request.
4. Merge, then tag the merge commit with `v<version>` and push the tag.
5. Create the GitHub release from the changelog section.
6. Verify the published path in a disposable home:

   ```sh
   npx -y github:mithatakbulut/personal-engineering-skills doctor
   ```

7. Record the release commit, tag, and CI run in the PR or release notes.

## Rollback

Publish a new version that fixes the problem. Do not move or delete a published tag: Codex homes record the tag as a ref, and moving it makes the recorded pin and the installed files disagree. If a release must be withdrawn, mark the GitHub release as withdrawn and publish the next patch.

## First release notes

The initial release covers:

- the `pes-mode` workflow, 22 playbooks, 74 skills, and 25 engineering principles;

- role-based model routing with a machine-local sheet, no silent fallback, and opt-in adaptive routing;
- independent review, evidence-based verification, and visual PR evidence;
- supervised browser actions for consequential live-service changes;
- an installer for Claude Code, Codex, Antigravity, and Kiro, with backup, restore, update, doctor, and uninstall;
- deterministic pinned upstream regeneration and a change-aware CI merge gate.

Known limitations are listed in the changelog and in [capability-matrix.md](../capability-matrix.md). Do not describe instruction-based policies as enforcement.
