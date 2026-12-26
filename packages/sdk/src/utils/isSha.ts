export const isSha = (value: unknown): value is string =>
  typeof value === "string" && /^[\da-f]{40}$/i.test(value);
