import type { PrHeading } from "../prs/PrsService.ts";
import type { OpenPullRequestsIn } from "./openPullRequestsIn.ts";

export type PullRequestAddress = Pick<
  PrHeading,
  "number" | "orgLogin" | "repoName"
>;

/** the default port of `@reviewflow/app`, which only listens on the user's computer */
export const localAppUrl = "http://127.0.0.1:7450";

/** The address of a pull request outside the webapp, on its review if asked. */
export const externalPullRequestUrl = (
  place: Exclude<OpenPullRequestsIn, "webapp">,
  { orgLogin, repoName, number }: PullRequestAddress,
  tab?: "review",
): string => {
  if (place === "github") {
    return `https://github.com/${orgLogin}/${repoName}/pull/${String(number)}`;
  }
  const params = new URLSearchParams({
    repo: `${orgLogin}/${repoName}`,
    number: String(number),
    ...(tab && { tab }),
  });
  return `${localAppUrl}/pull-request?${params.toString()}`;
};
