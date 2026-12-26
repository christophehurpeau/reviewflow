import type { PrHeading } from "@reviewflow/modules";
import type { PullRequestTab } from "@reviewflow/ui";

/** The webapp's page of a pull request; without `tab`, the one it opens on. */
export const pullRequestHref = (
  {
    orgLogin,
    repoName,
    number,
  }: Pick<PrHeading, "number" | "orgLogin" | "repoName">,
  tab?: PullRequestTab,
) =>
  ({
    pathname: "/pr/[owner]/[repo]/[number]",
    params: {
      owner: orgLogin,
      repo: repoName,
      number: String(number),
      ...(tab === undefined ? {} : { tab }),
    },
  }) as const;
