import type { PrHeading } from "@reviewflow/modules";
import type { ReactNode } from "react";
import { RequestReviewScreen } from "./RequestReviewScreen.tsx";
import { useReviewRequest } from "./useReviewRequest.ts";

interface RequestReviewViewProps {
  pr: PrHeading;
  onLeave: () => void;
}

export function RequestReviewView({
  pr,
  onLeave,
}: RequestReviewViewProps): ReactNode {
  const request = useReviewRequest(pr, { onDone: onLeave });

  return <RequestReviewScreen {...request} onOpenPullRequest={onLeave} />;
}
