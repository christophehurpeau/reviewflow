import type { PullRequestAddress } from "@reviewflow/modules";
import type { PullRequestRef } from "@reviewflow/sdk";

export const pullRequestRefOf = ({
  orgLogin,
  repoName,
  number,
}: PullRequestAddress): PullRequestRef => ({
  ownerRepo: `${orgLogin}/${repoName}`,
  number,
});
