import type { ReviewflowPr } from "@reviewflow/core";
import type { PrHeading } from "@reviewflow/modules";

export const toPrHeading = (pr: ReviewflowPr): PrHeading => ({
  orgLogin: pr.account.login,
  repoName: pr.repo.name,
  number: pr.pr.number,
  title: pr.title,
  isClosed: pr.isClosed,
});
