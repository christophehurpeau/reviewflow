import { Logger } from "nightingale-logger";
import { clientId, clientSecret } from "./github.ts";

const logger = new Logger("reviewflow:webapp-server:githubToken");

/**
 * GitHub's endpoint for an OAuth app to check or revoke a token it issued,
 * authenticated as the app itself: neither call spends the user's rate limit.
 */
const applicationTokenUrl = `https://api.github.com/applications/${encodeURIComponent(
  clientId,
)}/token`;

const callApplicationToken = (
  method: "DELETE" | "POST",
  accessToken: string,
): Promise<Response> =>
  fetch(applicationTokenUrl, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/json",
      "User-Agent": "reviewflow",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({ access_token: accessToken }),
    signal: AbortSignal.timeout(5000),
  });

/**
 * `false` once the user revoked the grant (or GitHub revoked the token);
 * `undefined` when GitHub could not tell, which must not sign anyone out.
 */
export const isGithubTokenGranted = async (
  accessToken: string,
): Promise<boolean | undefined> => {
  try {
    const response = await callApplicationToken("POST", accessToken);
    if (response.ok) return true;
    if (response.status === 404) return false;
    logger.warn("Unexpected answer checking a github token", {
      status: response.status,
    });
    return undefined;
  } catch (error: unknown) {
    logger.warn("Could not check a github token", { error });
    return undefined;
  }
};

/** best effort: signing out must not fail because github is unreachable */
export const revokeGithubToken = async (accessToken: string): Promise<void> => {
  try {
    const response = await callApplicationToken("DELETE", accessToken);
    // 404: already revoked
    if (!response.ok && response.status !== 404) {
      logger.warn("Unexpected answer revoking a github token", {
        status: response.status,
      });
    }
  } catch (error: unknown) {
    logger.warn("Could not revoke a github token", { error });
  }
};
