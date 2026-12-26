/** `app`: the one the user runs on their computer, `npx @reviewflow/app` */
export const openPullRequestsInValues = ["webapp", "github", "app"] as const;

/** where the webapp opens a pull request */
export type OpenPullRequestsIn = (typeof openPullRequestsInValues)[number];

/** for a user who chose nothing */
export const defaultOpenPullRequestsIn: OpenPullRequestsIn = "webapp";

export const isOpenPullRequestsIn = (
  value: unknown,
): value is OpenPullRequestsIn =>
  (openPullRequestsInValues as readonly unknown[]).includes(value);
