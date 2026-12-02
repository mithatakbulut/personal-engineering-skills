#!/usr/bin/env node
// Fail-closed merge gate for PES CI.
//
// `CI required` is the only check branch protection should require. It passes
// only when change detection succeeded and every job the selector required for
// this revision succeeded. Intentionally skipped jobs pass only when they were
// not required; failures, cancellations, and unexpected skips fail.

import { pathToFileURL } from "node:url";

export const JOB_IDS = ["core", "upstream", "statechart", "watch-pr", "macos", "windows"];
const PASSING = new Set(["success", "skipped"]);

export function evaluateGate({
  draft = false,
  mode,
  needs = {},
  requiredJobs = null,
  expectedJobs = JOB_IDS,
} = {}) {
  if (draft) {
    return {
      ok: false,
      failures: ["draft pull request: verification is deferred until the PR is marked ready for review"],
    };
  }

  const failures = [];
  if (mode !== "full" && mode !== "targeted") {
    failures.push(`change detection returned an invalid mode: ${JSON.stringify(mode)}`);
  }

  const changes = needs.changes;
  if (!changes) failures.push("change detection job is missing");
  else if (changes.result !== "success") {
    failures.push(`change detection did not succeed (${changes.result ?? "missing"})`);
  }

  if (!Array.isArray(requiredJobs) || requiredJobs.length === 0) {
    failures.push("change detection returned no required jobs; refusing to report success");
  }
  const required = new Set(Array.isArray(requiredJobs) ? requiredJobs : []);
  if (!required.has("core")) {
    failures.push("core verification is not in the required job list");
  }
  for (const job of required) {
    if (!expectedJobs.includes(job)) failures.push(`change detection required an unknown job: ${job}`);
  }
  if (mode === "full") {
    for (const job of expectedJobs) {
      if (!required.has(job)) failures.push(`full CI did not require ${job}`);
    }
  }

  for (const job of expectedJobs) {
    const result = needs[job]?.result;
    if (required.has(job)) {
      if (result !== "success") failures.push(`${job}: required but ${result ?? "missing"}`);
    } else if (!PASSING.has(result)) {
      failures.push(`${job}: not required but ${result ?? "missing"}; a job that runs must not fail, cancel, or disappear`);
    }
  }

  return { ok: failures.length === 0, failures };
}

function readJson(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`${name} is not valid JSON: ${error.message}`);
  }
}

function main() {
  let needs;
  let requiredJobs;
  try {
    needs = readJson("NEEDS_JSON", {});
    requiredJobs = readJson("REQUIRED_JOBS", null);
  } catch (error) {
    console.error(`CI gate failed: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const mode = process.env.MODE;
  const draft = process.env.DRAFT === "true";
  const result = evaluateGate({ draft, mode, needs, requiredJobs });

  console.log("Job results:");
  for (const job of ["changes", ...JOB_IDS]) {
    const required = Array.isArray(requiredJobs) && requiredJobs.includes(job);
    const jobResult = needs[job]?.result ?? "missing";
    console.log(`  ${job.padEnd(12)} ${String(jobResult).padEnd(10)} ${required ? "required" : "optional"}`);
  }

  if (!result.ok) {
    console.error("\nCI required check FAILED:");
    for (const failure of result.failures) console.error(`  - ${failure}`);
    process.exitCode = 1;
    return;
  }

  console.log(`\nCI required check PASSED: ${mode} mode; required jobs: ${requiredJobs.join(", ")}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
