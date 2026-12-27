type NameMatcher = (name: string) => boolean;

/** each part is searched from the end of the previous one, never backwards */
const createWildcardMatcher = (parts: string[]): NameMatcher => {
  const start = parts[0]!;
  const end = parts.at(-1)!;
  const middle = parts.slice(1, -1).filter((part) => part !== "");

  return (name) => {
    if (name.length < start.length + end.length) return false;
    if (!name.startsWith(start) || !name.endsWith(end)) return false;
    const searched = name.slice(start.length, name.length - end.length);
    let position = 0;
    for (const part of middle) {
      const index = searched.indexOf(part, position);
      if (index === -1) return false;
      position = index + part.length;
    }
    return true;
  };
};

/**
 * Name patterns as GitHub's rulesets write them, kept simple: `*` stands for
 * any characters, none included, and everything else for itself, case aside.
 * A pattern covers the whole name: `infra-*` matches `infra-api`, not
 * `old-infra-api`. To test several names, create the matcher once.
 */
export const createNamePatternsMatcher = (
  patterns: readonly string[],
): NameMatcher => {
  const exactNames = new Set<string>();
  const wildcardMatchers: NameMatcher[] = [];
  for (const pattern of new Set(patterns)) {
    const parts = pattern.toLowerCase().split("*");
    if (parts.length === 1) exactNames.add(parts[0]!);
    else wildcardMatchers.push(createWildcardMatcher(parts));
  }

  return (name) => {
    const lowerCasedName = name.toLowerCase();
    return (
      exactNames.has(lowerCasedName) ||
      wildcardMatchers.some((matches) => matches(lowerCasedName))
    );
  };
};

/** see `createNamePatternsMatcher` */
export const matchesAnyNamePattern = (
  patterns: readonly string[],
  name: string,
): boolean => createNamePatternsMatcher(patterns)(name);

/** see `createNamePatternsMatcher` */
export const matchesNamePattern = (pattern: string, name: string): boolean =>
  matchesAnyNamePattern([pattern], name);
