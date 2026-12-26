import type { ReviewflowPr } from "./mongo.ts";

export const buildPullRequestUrl = ({
  account,
  repo,
  pr,
}: Pick<ReviewflowPr, "account" | "pr" | "repo">): string =>
  `https://github.com/${account.login}/${repo.name}/pull/${pr.number}`;
