import type { PrHeading } from "@reviewflow/modules";
import { useReviewRequest } from "@reviewflow/ui";
import type { ReactNode } from "react";
import { RequestReviewScreen } from "./RequestReviewScreen.tsx";
import { pullRequestRefOf } from "./pullRequestRefOf.ts";
import { useLinkedPullRequestDataSource } from "./useLinkedPullRequestDataSource.ts";

interface RequestReviewViewProps {
  pr: PrHeading;
  onLeave: () => void;
}

export function RequestReviewView({
  pr,
  onLeave,
}: RequestReviewViewProps): ReactNode {
  const dataSource = useLinkedPullRequestDataSource();
  const request = useReviewRequest(pullRequestRefOf(pr), {
    dataSource,
    onDone: onLeave,
  });

  return <RequestReviewScreen {...request} onOpenPullRequest={onLeave} />;
}
