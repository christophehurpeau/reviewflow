import type { AccountType } from "@reviewflow/core";
import { ACCOUNT_OPTIONS_SCHEMA_PATH } from "@reviewflow/modules";

/** Base url of the webapp, linked from slack messages and pull request bodies. */
const baseUrl = (): string =>
  (process.env.REVIEWFLOW_APP_URL || "").replace(/\/+$/, "");

/**
 * The url used to end with the `/app` base path the screens were served under,
 * which now holds the oauth routes only: left there, every link written to a
 * pull request or to slack would point at a redirect instead of the webapp.
 */
export const checkWebappUrlConfig = (): void => {
  if (!process.env.REVIEWFLOW_APP_URL) {
    throw new Error("Missing env variable: REVIEWFLOW_APP_URL");
  }
  if (new URL(baseUrl()).pathname !== "/") {
    throw new Error(
      `Invalid env variable REVIEWFLOW_APP_URL: the webapp is served at the root, "${baseUrl()}" has a path`,
    );
  }
};

export const webappUrl = (path: string): string => `${baseUrl()}${path}`;

/** the screen following the same pull request buckets as the slack home */
export const prsUrl = (): string => webappUrl("/prs");

export const orgSettingsUrl = (orgLogin: string): string =>
  webappUrl(`/org/${encodeURIComponent(orgLogin)}`);

export const accountOptionsUrl = (
  accountType: AccountType,
  login: string,
): string =>
  accountType === "Organization"
    ? webappUrl(`/org/${encodeURIComponent(login)}/configuration`)
    : webappUrl("/user");

/** written in `reviewflow.json`, so that editors and readers find its schema */
export const accountOptionsSchemaUrl = (): string =>
  webappUrl(ACCOUNT_OPTIONS_SCHEMA_PATH);
