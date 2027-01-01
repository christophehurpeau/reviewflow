import type { GitHubTransport, HttpAnswer, HttpRequest } from "@reviewflow/sdk";
import { createGitHubTransport } from "@reviewflow/sdk";
import { ResourcesServerError } from "liwi-resources-server";
import { Logger } from "nightingale-logger";

const logger = new Logger("reviewflow:webapp-server:userTransport");

const apiRoot = "https://api.github.com/";
const timeoutMs = 30_000;

const messageOf = (body: string): string => {
  try {
    const { message } = JSON.parse(body) as { message?: unknown };
    return typeof message === "string" ? message : "";
  } catch {
    return "";
  }
};

/** a GraphQL query past the limit is answered with a 200 and an error of this type */
const isGraphqlRateLimited = ({ path }: HttpRequest, body: string): boolean => {
  // read twice only when it may be one: the word can also be in a comment
  if (path !== "graphql" || !body.includes("RATE_LIMIT")) return false;
  try {
    const { errors } = JSON.parse(body) as { errors?: { type?: string }[] };
    return (errors ?? []).some(
      ({ type }) => type === "RATE_LIMITED" || type === "RATE_LIMIT",
    );
  } catch {
    return false;
  }
};

const isRestRateLimited = (response: Response, body: string): boolean =>
  response.status === 429 ||
  (response.status === 403 &&
    (response.headers.get("x-ratelimit-remaining") === "0" ||
      response.headers.has("retry-after") ||
      /rate limit/i.test(messageOf(body))));

const secondsToWait = (headers: Headers, now: number): number | null => {
  const retryAfter = Number(headers.get("retry-after") ?? Number.NaN);
  if (Number.isFinite(retryAfter)) return retryAfter;
  // a secondary limit leaves requests in the primary one, whose reset says nothing
  if (headers.get("x-ratelimit-remaining") !== "0") return null;
  const reset = Number(headers.get("x-ratelimit-reset") ?? Number.NaN);
  return Number.isFinite(reset) ? Math.max(0, reset - now / 1000) : null;
};

const rateLimitedError = (headers: Headers): ResourcesServerError => {
  const seconds = secondsToWait(headers, Date.now());
  const minutes =
    seconds === null ? null : Math.max(1, Math.ceil(seconds / 60));
  const wait =
    minutes === null
      ? "in a few minutes"
      : `in ${String(minutes)} minute${minutes === 1 ? "" : "s"}`;
  return new ResourcesServerError(
    "TOO_MANY_REQUESTS",
    `You reached the GitHub rate limit of your account, shared with your other tools. Try again ${wait}`,
  );
};

/**
 * What the sdk's transport cannot tell from its message alone is raised here,
 * where the status and headers are known. Any other refusal goes on to the sdk,
 * which raises GitHub's own message. No error holds the request: it carries
 * the user's token.
 */
const raiseKnownFailure = (
  request: HttpRequest,
  response: Response,
  body: string,
): void => {
  if (response.status === 401) {
    throw new ResourcesServerError(
      "UNAUTHENTICATED",
      "Your github authorization expired, sign in again",
    );
  }
  if (
    isRestRateLimited(response, body) ||
    isGraphqlRateLimited(request, body)
  ) {
    throw rateLimitedError(response.headers);
  }
  if (response.status === 406) {
    throw new ResourcesServerError(
      "BAD_REQUEST",
      "GitHub does not serve a diff of more than 300 files or 20,000 lines. Open the pull request on GitHub to read it",
    );
  }
  if (response.status >= 500) {
    throw new ResourcesServerError(
      "UNAVAILABLE",
      `GitHub failed to answer (HTTP ${String(response.status)}), try again`,
    );
  }
};

const queryNameOf = ({ path, body }: HttpRequest): string =>
  path === "graphql"
    ? (/\b(?:query|mutation) (\w+)/.exec(body ?? "")?.[1] ?? path)
    : path;

const sendAsUser = async (
  accessToken: string,
  request: HttpRequest,
): Promise<HttpAnswer> => {
  const { method, path, accept, body } = request;
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${apiRoot}${path}`, {
      method,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept,
        "user-agent": "reviewflow",
        "x-github-api-version": "2022-11-28",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body,
    });
    text = await response.text();
  } catch (error) {
    logger.warn("GitHub did not answer", {
      method,
      request: queryNameOf(request),
      reason: error instanceof Error ? error.name : undefined,
    });
    // a write may have landed: the message must not say that it did not
    throw new ResourcesServerError(
      "UNAVAILABLE",
      method === "GET"
        ? "GitHub did not answer, try again"
        : "GitHub did not answer in time: read the pull request again before trying again",
    );
  }

  logger.debug("github request", {
    method,
    request: queryNameOf(request),
    status: response.status,
    resource: response.headers.get("x-ratelimit-resource"),
    used: response.headers.get("x-ratelimit-used"),
    remaining: response.headers.get("x-ratelimit-remaining"),
  });
  raiseKnownFailure(request, response, text);
  return { status: response.status, body: text };
};

/** GitHub as the signed-in user: their rights, and their rate limit */
export const createUserTransport = (accessToken: string): GitHubTransport => {
  const transport = createGitHubTransport((request) =>
    sendAsUser(accessToken, request),
  );
  return {
    ...transport,
    graphql: async <Data>(
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      const result = await transport.graphql<Data>(query, variables);
      // what a part does without is not shown, so the log names it: field paths
      // only, never GitHub's sentence, which can quote values
      if (result.errorPaths !== undefined) {
        logger.warn("GitHub refused fields", {
          request: /\b(?:query|mutation) (\w+)/.exec(query)?.[1],
          paths: result.errorPaths,
        });
      }
      return result;
    },
  };
};
