/**
 * An error for the server's log. Database messages, and drizzle's own, quote what people typed, their addresses and even session
 * tokens, so only the code is kept.
 */
export function safeError(problem: string, error: unknown): Error {
  const seen = new Set<unknown>();
  for (let e = error; e && typeof e === "object" && !seen.has(e); e = (e as { cause?: unknown }).cause) {
    seen.add(e);
    const { code } = e as { code?: unknown };
    if (typeof code === "string" && /^[A-Z0-9_]{3,30}$/.test(code)) return new Error(`${problem} ${code}`);
  }
  return new Error(`${problem} unknown`);
}
