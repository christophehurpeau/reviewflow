/**
 * The errors the oauth routes send back to the webapp, as codes in its `error`
 * query parameter. Only a known code is shown: the parameter is part of a url
 * anyone can send, so a free text would let them write the site's own error.
 */
export const webappErrorMessages = {
  "github-refused": "GitHub refused the sign in.",
  "github-not-started-here": "GitHub sign in expired or was not started here.",
  "github-no-token": "Could not get access token.",
  "slack-refused": "Slack refused the authorization.",
  "slack-not-started-here":
    "Slack authorization expired or was not started here.",
  "slack-no-token": "Could not get slack access token.",
  "slack-no-team-id": "Invalid token: no team id.",
  "slack-team-mismatch": "Invalid slack team.",
  "slack-owner-required":
    "Only an owner of the organization can replace its slack workspace.",
  "not-org-member": "You are not a member of this organization.",
  "org-not-installed": "Organization is not installed.",
  "org-not-linked-to-slack":
    "Organization is not linked to slack. Install it first.",
} as const;

export type WebappErrorCode = keyof typeof webappErrorMessages;

const isWebappErrorCode = (value: unknown): value is WebappErrorCode =>
  typeof value === "string" && Object.hasOwn(webappErrorMessages, value);

/** `undefined` for anything but a known code. */
export const webappErrorMessage = (code: unknown): string | undefined =>
  isWebappErrorCode(code) ? webappErrorMessages[code] : undefined;
