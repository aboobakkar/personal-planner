import { createInterface } from "node:readline/promises";

/** Asks a person to type `expected`. Refuses to run where nobody is there to read the question. */
export async function confirmTyped(question: string, expected: string) {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI || process.env.VERCEL) {
    throw new Error("This needs a person at a terminal. Nothing was changed.");
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`${question}\nType "${expected}" to continue: `);
  prompt.close();
  if (answer.trim() !== expected) throw new Error("Not confirmed. Nothing was changed.");
}

/** Database errors can quote the connection details, so only the message of known errors is printed. */
export function fail(error: unknown): never {
  console.error(error instanceof Error ? `${error.name}: ${error.message}`.replace(/postgres(ql)?:\/\/\S+/g, "[address hidden]") : "Failed.");
  process.exit(1);
}
