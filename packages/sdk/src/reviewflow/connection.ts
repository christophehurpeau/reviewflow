/**
 * What a host checks before storing a reviewflow `{ url, token }`, so a value
 * that can never work is refused with its reason instead of being stored and
 * failing at every read.
 */

const loopbackHostnames = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The server is its origin: reviewflow serves the api at the root, and a url
 * copied from the tokens page carries a path that is not part of it. The token
 * goes along with every request, so it travels in clear text only to this
 * machine.
 */
export const normaliseReviewflowUrl = (url: string): string => {
  const parsed = ((): URL | null => {
    try {
      return new URL(url.trim());
    } catch {
      return null;
    }
  })();
  if (
    parsed === null ||
    (parsed.protocol !== "https:" && parsed.protocol !== "http:")
  ) {
    throw new Error(
      "the reviewflow url is the server's address, e.g. https://reviewflow.example.com",
    );
  }
  if (parsed.protocol === "http:" && !loopbackHostnames.has(parsed.hostname)) {
    throw new Error(
      `the reviewflow url must be https: the token would travel in clear text to ${parsed.hostname}`,
    );
  }
  return parsed.origin;
};

/** every personal token reviewflow issues starts with it */
export const reviewflowTokenPrefix = "rfp_";

/** The token as stored: trimmed, and refused when it is not a reviewflow personal token. */
export const normaliseReviewflowToken = (token: string): string => {
  const trimmed = token.trim();
  if (!trimmed.startsWith(reviewflowTokenPrefix)) {
    throw new Error(
      `a reviewflow personal token starts with ${reviewflowTokenPrefix}`,
    );
  }
  return trimmed;
};

/** A message safe to log or answer with: the token never survives it. */
export const withoutToken = (message: string, token: string): string =>
  token === "" ? message : message.split(token).join("[token]");
