import test from "node:test";
import { runChecks } from "./checks.mjs";

test("local login security and synthetic rule learning", async () => {
  const result = await runChecks();
  console.log(result.checks.join("\n"));
});
