import assert from "node:assert/strict";
import test from "node:test";

import { JOB_IDS, evaluateGate } from "./gate.mjs";

const results = (overrides = {}) => {
  const needs = { changes: { result: "success" } };
  for (const job of JOB_IDS) needs[job] = { result: "success" };
  for (const [job, result] of Object.entries(overrides)) {
    needs[job] = result === null ? { result: "skipped" } : { result };
  }
  return needs;
};

const targeted = (...required) => ({
  mode: "targeted",
  needs: results(),
  requiredJobs: ["core", ...required],
});

test("targeted CI passes when every required job succeeds and the rest skip", () => {
  const result = evaluateGate({
    ...targeted("upstream"),
    needs: results({ statechart: null, "watch-pr": null, macos: null, windows: null }),
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.failures, []);
});

test("a required job failure fails the gate", () => {
  const result = evaluateGate({
    ...targeted("statechart"),
    needs: results({ statechart: "failure" }),
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /statechart: required but failure/);
});

test("a required job cancellation fails the gate", () => {
  const result = evaluateGate({
    ...targeted("macos"),
    needs: results({ macos: "cancelled" }),
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /macos: required but cancelled/);
});

test("a required job skipped unexpectedly fails the gate", () => {
  const result = evaluateGate({
    ...targeted("windows"),
    needs: results({ windows: "skipped" }),
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /windows: required but skipped/);
});

test("a required job missing from needs fails the gate", () => {
  const needs = results();
  delete needs["watch-pr"];
  const result = evaluateGate({
    mode: "targeted",
    needs,
    requiredJobs: ["core", "watch-pr"],
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /watch-pr: required but missing/);
});

test("an optional job that runs and fails still fails the gate", () => {
  const result = evaluateGate({
    ...targeted("upstream"),
    needs: results({ statechart: "failure" }),
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /statechart: not required but failure/);
});

test("an optional job that runs and succeeds is harmless", () => {
  const result = evaluateGate({
    ...targeted("upstream"),
    needs: results({ statechart: "success" }),
  });
  assert.equal(result.ok, true);
});

test("change detection failure fails even when every job succeeds", () => {
  const needs = results();
  needs.changes = { result: "failure" };
  const result = evaluateGate({
    mode: "targeted",
    needs,
    requiredJobs: ["core"],
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /change detection did not succeed/);
});

test("an empty required list fails instead of reporting success", () => {
  const result = evaluateGate({
    mode: "targeted",
    needs: results(),
    requiredJobs: [],
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /no required jobs/);
});

test("core must always be required", () => {
  const result = evaluateGate({
    mode: "targeted",
    needs: results(),
    requiredJobs: ["upstream"],
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /core verification is not in the required job list/);
});

test("an unknown required job fails the gate", () => {
  const result = evaluateGate({
    mode: "targeted",
    needs: results(),
    requiredJobs: ["core", "mystery"],
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /unknown job: mystery/);
});

test("an invalid mode fails the gate", () => {
  for (const mode of [undefined, "", "partial"]) {
    const result = evaluateGate({
      mode,
      needs: results(),
      requiredJobs: ["core"],
    });
    assert.equal(result.ok, false, String(mode));
    assert.match(result.failures.join("\n"), /invalid mode/);
  }
});

test("full CI requires every job and rejects an incomplete selection", () => {
  const complete = evaluateGate({
    mode: "full",
    needs: results(),
    requiredJobs: JOB_IDS,
  });
  assert.equal(complete.ok, true);

  const incomplete = evaluateGate({
    mode: "full",
    needs: results(),
    requiredJobs: ["core", "upstream"],
  });
  assert.equal(incomplete.ok, false);
  assert.match(incomplete.failures.join("\n"), /full CI did not require statechart/);
});

test("draft pull requests never report success", () => {
  const result = evaluateGate({
    ...targeted(),
    draft: true,
  });
  assert.equal(result.ok, false);
  assert.match(result.failures.join("\n"), /draft pull request/);
});

test("every expected job is represented in the result table", () => {
  assert.deepEqual(JOB_IDS, ["core", "upstream", "statechart", "watch-pr", "macos", "windows"]);
});
