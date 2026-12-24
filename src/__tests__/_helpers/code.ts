import { getErrorCode } from "../../utils/errors";

/** Error code thrown by `run`, "NO_THROW" when it returns, or "UNCODED" for foreign errors. */
export function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return getErrorCode(error) ?? "UNCODED";
  }
  return "NO_THROW";
}

/** Same as {@link codeOf} for a promise-returning function. */
export async function rejectionCodeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    return getErrorCode(error) ?? "UNCODED";
  }
  return "NO_THROW";
}
