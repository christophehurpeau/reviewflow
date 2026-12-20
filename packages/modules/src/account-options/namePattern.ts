const escapeRegExp = (text: string): string =>
  text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);

/**
 * A name pattern as GitHub's rulesets write them, kept simple: `*` stands for
 * any characters, none included, and everything else for itself, case aside.
 * The pattern covers the whole name: `infra-*` matches `infra-api`, not
 * `old-infra-api`.
 */
export const matchesNamePattern = (pattern: string, name: string): boolean =>
  new RegExp(`^${pattern.split("*").map(escapeRegExp).join(".*")}$`, "i").test(
    name,
  );

export const matchesAnyNamePattern = (
  patterns: readonly string[],
  name: string,
): boolean => patterns.some((pattern) => matchesNamePattern(pattern, name));
