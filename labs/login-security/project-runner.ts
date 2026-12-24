import { assess } from "../../lib/note/engine";
import { runProjectAgent } from "./project-agent.mjs";

const result = await runProjectAgent(assess);
console.log(JSON.stringify(result, null, 2));
if (result.steps.some((step) => "passed" in step && !step.passed)) process.exitCode = 1;
