import test from "node:test";
import { runChecks } from "./checks.mjs";
import assert from "node:assert/strict";
import { runAudit } from "./audit.mjs";

test("local login security and synthetic rule learning", async () => {
  const result = await runChecks();
  console.log(result.checks.join("\n"));
});

test("bounded local security probes and technique classification", async () => {
  const result = await runAudit();
  assert.equal(result.passed, result.total);
  assert.equal(result.aiCorrect, result.total);
  assert.equal(result.learning.correct, result.learning.total);
});
