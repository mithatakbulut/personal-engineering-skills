# Playwright capture template

Adapt the selectors, fixtures, and startup command to the project. Delete the temporary spec before committing. Keep media in the evidence directory outside the repository.

## Fixed-state capture

```ts
import { test } from "@playwright/test";
import { installApiFixtures } from "./fixtures"; // the project's own fixtures

test.use({ video: "on", viewport: { width: 1280, height: 720 } });

test("capture PR evidence", async ({ page }) => {
  const out = process.env.PES_EVIDENCE_CAPTURE_DIR;
  if (!out) throw new Error("Set PES_EVIDENCE_CAPTURE_DIR");

  await installApiFixtures(page);

  // The user flow that proves the change.
  await page.goto("/#/changed-screen");
  await page.getByRole("dialog", { name: "Changed panel" }).waitFor();
  await page.waitForTimeout(400); // let the open animation settle

  await page.screenshot({ path: `${out}/after-default.png` });

  await page.getByRole("button", { name: "Open details" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/after-detail.png` });

  // Narrow viewport last, so the recording shows the desktop flow first.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/after-mobile.png` });
});
```

Run it with the project's normal e2e command and a dedicated output directory:

```sh
mkdir -p "$PES_EVIDENCE_CAPTURE_DIR/test-results"
PLAYWRIGHT_OUTPUT_DIR="$PES_EVIDENCE_CAPTURE_DIR/test-results" \
PLAYWRIGHT_JSON_REPORT="$PES_EVIDENCE_CAPTURE_DIR/results.json" \
PLAYWRIGHT_HTML_REPORT="$PES_EVIDENCE_CAPTURE_DIR/html" \
npx playwright test e2e/tmp-pr-evidence.spec.ts

find "$PES_EVIDENCE_CAPTURE_DIR/test-results" -name video.webm -print
cp "$PES_EVIDENCE_CAPTURE_DIR/test-results"/*/video.webm "$PES_EVIDENCE_CAPTURE_DIR/demo.webm"
```

Some projects use a custom port variable to avoid a running dev server. Read `playwright.config.ts` instead of assuming one.

## Before and after

The baseline must come from the base commit, not from a CSS toggle in the current build.

```sh
REPO="$(git rev-parse --show-toplevel)"
BASE_SHA="$(git merge-base HEAD origin/main)"
BEFORE_DIR="$PES_EVIDENCE_CAPTURE_DIR/before-worktree"

git worktree add --detach "$BEFORE_DIR" "$BASE_SHA"
# Copy or recreate the temporary spec and its required fixtures there.
# Run the same capture command with PES_EVIDENCE_CAPTURE_DIR pointed at before/.
git worktree remove "$BEFORE_DIR" --force
```

Use the same viewport, theme, locale, fixture data, and user flow on both sides. Keep the before files untouched after capture.

Name files so the PR body reads naturally:

```markdown
| Before | After |
| --- | --- |
| ![Before](before.png) | ![After](after.png) |
```

## Choosing states

Capture only what proves the change:

- The default state after the fix.
- The interaction that used to be broken.
- The edge state named in the issue: empty, error, long content, single item.
- A narrow viewport when layout broke there.
- The loading or pending state only when it is part of the fix.

Avoid:

- Real customer data, production accounts, credentials, or personal information.
- Cookie banners, dev overlays, React Query devtools, and broken image icons.
- Giant full-page screenshots when a focused crop tells the story.
- Long recordings. Aim for 10 to 30 seconds and stop after the result is visible.

## Video

Playwright records one video per test context. Keep the recorded flow short and purposeful:

```ts
test.use({
  video: { mode: "on", size: { width: 1280, height: 720 } },
  viewport: { width: 1280, height: 720 },
});
```

A recording should show the interaction and its resulting state. Do not record setup, login with real credentials, or a full regression suite.
