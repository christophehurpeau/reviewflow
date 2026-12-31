import { stripVTControlCharacters } from "node:util";

const maxLength = 2000;

/** What a failing hook printed: its end, where the failure is. */
export const failureOutputOf = (error: unknown): string => {
  const cause = error instanceof Error ? error.cause : undefined;
  const output =
    typeof cause === "object" && cause !== null && "stderr" in cause
      ? stripVTControlCharacters(String(cause.stderr)).trim()
      : "";
  if (output !== "") return output.slice(-maxLength);
  return error instanceof Error ? error.message : String(error);
};
