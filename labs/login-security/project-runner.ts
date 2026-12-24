import { assess } from "../../lib/note/engine";
import { runProjectAgent } from "./project-agent.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const result = await runProjectAgent(assess);
const reportDirectory = new URL("./reports/", import.meta.url);
await mkdir(reportDirectory, { recursive: true });
const reportFile = new URL(`${randomUUID()}.json`, reportDirectory);
await writeFile(reportFile, JSON.stringify({ createdAt: new Date().toISOString(), ...result }, null, 2), { flag: "wx" });
console.log(JSON.stringify({ ...result, report: fileURLToPath(reportFile) }, null, 2));
if (result.steps.some((step) => "passed" in step && !step.passed)) process.exitCode = 1;
