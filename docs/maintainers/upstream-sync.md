# Upstream sync

PES is a transformed distribution of pinned upstream work. Regeneration is deterministic, and a manual edit to generated output is a bug: the next sync removes it.

## Pins

| Component | Repository | Revision | License |
|---|---|---|---|
| Primary port | `chhoumann/t3-pstack` | `a3647e53ad32e4139d4a26ecaba31624118889af` (`v2.9.1`) | MIT |
| Upstream skills | `cursor/plugins` (`pstack`, `cursor-team-kit`, `thermos`) | `eb55343ae3a4756eb49fee9367d1e870992414b4` | MIT |
| PR skills | `t3dotgg/tstack` | `11e37a74d0a6868c121cd0910ab2b3bd9873b92a` | MIT |

The pins live in [`upstream.lock.yaml`](../../upstream.lock.yaml). `tools/verify-upstream.mjs` fetches the two checkouts used for regeneration, verifies each is clean at its pinned commit, regenerates twice, runs the validator, and compares the managed output with the committed tree. The `cursor/plugins` revision is recorded in the lock and carried inside the primary port's tree.

## What is generated

`tools/sync-upstream.mjs` rebuilds:

- `plugins/pes` from the primary port's plugin, plus the three vendored tstack skills.
- `tools/install` and `tools/install.mjs` from the primary port, with PES transforms.
- `tools/plugin.mjs` and `tools/frozen-hooks.json`.
- `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json`.

Transforms rename the namespace, apply PES policy overlays, rewrite distribution URLs, set shared metadata, and update `PES_DESCRIPTION`. `REQUIRED_OVERLAYS` lists text each regenerated tree must contain. If an upstream change stops an overlay from matching, the sync fails instead of writing a tree that quietly lost a policy.

## What is preserved

`PRESERVED_FILES` names the files PES owns. The sync copies them through byte for byte:

- the plugin README and icon;
- `fix-merge-conflicts`, `autopilot-stack`, and the live-progress helper;
- `supervised-browser` and `pr-visual-evidence`;
- the model-sheet scripts that implement atomic save and revert;
- the Antigravity, Claude Code, and Kiro installer adapters.

A new PES-owned skill or script must be added to `PRESERVED_FILES`, or the next sync deletes it. `tools/ci/changes.mjs` keeps its own copy of the list and a test asserts the two match.

## Local sync

Fetch both pinned revisions into disposable checkouts, then run:

```sh
node tools/sync-upstream.mjs --t3-pstack <dir> --tstack <dir>
node tools/validate-pes.mjs
node --test tools/test-hardening.mjs
node tools/verify-upstream.mjs
```

`--allow-unpinned` bypasses the HEAD check for local experimentation. Never commit a sync produced with it for a release.

## Changing generated output

1. Find the upstream source text.
2. Add or adjust the transform in `tools/sync-upstream.mjs`, or add the file to `PRESERVED_FILES` if PES now owns it.
3. Add the required output text to `REQUIRED_OVERLAYS` so a future upstream change fails loudly.
4. Regenerate, run the validator, and confirm `verify-upstream` passes.
5. Add or update a regression in `tools/test-hardening.mjs` when the change protects a behavior.

Do not edit generated files directly. A documentation-only file under `docs/` is not generated and is edited normally.

## Updating a pin

1. Review the upstream diff and the licenses at the new revision.
2. Update `upstream.lock.yaml` and any version or tag references.
3. Run the sync and review the full managed diff.
4. Update transforms and required overlays for intentional upstream changes.
5. Run the full local matrix and `verify-upstream`.
6. Let full CI run on the pull request. A pin change always selects the upstream job.

A sync that changes a license text fails until the local copies are updated. License files must stay byte-identical to their source; do not reformat them.

## Attribution

`THIRD_PARTY_NOTICES.md` is the source of truth for copyright, component scope, and pinned revisions. The root notice, the plugin notice, and the license reference notice are checked for consistency by `tools/validate-pes.mjs`. Each distributed plugin and skill reference keeps its own license copy on purpose.
