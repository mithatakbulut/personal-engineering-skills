// PES-authored uninstall handler: removes only PES-managed paths without touching unrelated skills or credentials.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readlinkSync, rmSync } from "node:fs";
import { join } from "node:path";

import { hasCli, PLUGIN_ID } from "./common.mjs";
import { sheetPath } from "./sheet.mjs";

export async function uninstallPes({ env, home, homes, settings, secretChecks, version, source }) {
  const rows = [];
  for (const target of homes) {
    const steps = [];
    if (target.harness === "antigravity") {
      const p = join(target.dir, "config", "plugins", "pes");
      if (existsSync(p)) {
        rmSync(p, { recursive: true, force: true });
        steps.push(`removed ${p}`);
      }
    } else if (target.harness === "claude" && hasCli(target.bin)) {
      try {
        execFileSync(target.bin, ["plugin", "uninstall", PLUGIN_ID], { stdio: "ignore" });
        steps.push(`uninstalled ${PLUGIN_ID}`);
      } catch {}
    } else if (target.harness === "codex" && hasCli(target.bin)) {
      try {
        execFileSync(target.bin, ["plugin", "remove", PLUGIN_ID], { stdio: "ignore" });
        steps.push(`removed ${PLUGIN_ID}`);
      } catch {}
      const link = join(target.dir, "pes-models.md");
      if (existsSync(link) || lstatSync(link, { throwIfNoEntry: false })) {
        rmSync(link, { force: true });
        steps.push(`removed ${link}`);
      }
    }
    if (target.harness === "claude") {
      const link = join(target.dir, "pes-models.md");
      if (lstatSync(link, { throwIfNoEntry: false })) {
        rmSync(link, { force: true });
        steps.push(`removed ${link}`);
      }
    }
    rows.push({ harness: target.harness, dir: target.dir, from: target.from, steps, checks: [] });
  }

  // OpenCode symlinks managed by PES
  const opencodeSkills = join(env.XDG_CONFIG_HOME?.trim() || join(home, ".config"), "opencode", "skills");
  for (const s of ["file-pr", "leaving-pr-comments", "babysit-pr"]) {
    const p = join(opencodeSkills, s);
    const st = lstatSync(p, { throwIfNoEntry: false });
    if (st?.isSymbolicLink() && readlinkSync(p).includes("pes")) {
      rmSync(p, { force: true });
    }
  }

  const sheet = sheetPath(env, home);
  const sheetSteps = [];
  const sheetDir = join(sheet, "..");
  if (existsSync(sheetDir)) {
    rmSync(sheetDir, { recursive: true, force: true });
    sheetSteps.push(`removed ${sheetDir}`);
  }

  return {
    command: "uninstall",
    version,
    source,
    settings: { ...settings, checks: secretChecks },
    homes: rows,
    sheet: { path: sheet, steps: sheetSteps, checks: [] },
    failed: 0,
    warnings: 0,
  };
}
