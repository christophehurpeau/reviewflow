const openedProtocols: ReadonlySet<string> = new Set([
  "http:",
  "https:",
  "mailto:",
]);

/**
 * What may be handed to the system, or null: it would start an application for
 * some links.
 */
export const externalUrl = (url: string): string | null => {
  const parsed = URL.parse(url);
  return parsed !== null && openedProtocols.has(parsed.protocol)
    ? parsed.href
    : null;
};
