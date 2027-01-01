import { inspect } from "node:util";

const describeError = (error: Error): string => {
  const { code } = error as { code?: unknown };
  const text = error.stack ?? `${error.name}: ${error.message}`;
  return [
    typeof code === "string" || typeof code === "number"
      ? `${text}\n    code: ${String(code)}`
      : text,
    ...(error.cause instanceof Error
      ? [`caused by ${describeError(error.cause)}`]
      : []),
  ].join("\n");
};

/**
 * Nothing of what an error carries beside its message: a failed command holds
 * all it printed, a failed request its headers.
 */
export const describeLogged = (values: unknown[]): string =>
  values
    .map((value) => {
      if (typeof value === "string") return value;
      return value instanceof Error ? describeError(value) : inspect(value);
    })
    .join(" ");
