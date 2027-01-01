import type { PrHeading, PrList } from "@reviewflow/modules";
import { toPrListParams } from "@reviewflow/modules";
import type { PullRequestTab } from "@reviewflow/ui";

/**
 * The webapp's page of a pull request; without `tab`, the one it opens on.
 * `list` is the one its previous and next buttons walk.
 */
export const pullRequestHref = (
  {
    orgLogin,
    repoName,
    number,
  }: Pick<PrHeading, "number" | "orgLogin" | "repoName">,
  {
    tab,
    sinceLastReview = false,
    merge = false,
    list,
  }: {
    tab?: PullRequestTab;
    /** on the review tab: the files changed since the viewer's last review */
    sinceLastReview?: boolean;
    /** with the bar confirming the merge */
    merge?: boolean;
    list?: PrList;
  } = {},
) =>
  ({
    pathname: "/pr/[owner]/[repo]/[number]",
    params: {
      owner: orgLogin,
      repo: repoName,
      number: String(number),
      ...(tab === undefined ? {} : { tab }),
      ...(sinceLastReview ? { scope: "since" } : {}),
      ...(merge ? { merge: "1" } : {}),
      ...(list === undefined ? {} : toPrListParams(list)),
    },
  }) as const;
