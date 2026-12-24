export function runProjectAgent(
  assess: typeof import("../../lib/note/engine").assess
): Promise<{ scope: string; steps: { check: string; passed?: boolean; [key: string]: unknown }[] }>;
