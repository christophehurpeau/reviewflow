import type { PrHeading } from "@reviewflow/modules";
import type { ReactNode } from "react";
import { MergeScreen } from "./MergeScreen.tsx";
import { usePullRequestMerge } from "./usePullRequestMerge.ts";

interface MergeViewProps {
  pr: PrHeading;
  onLeave: () => void;
}

export function MergeView({ pr, onLeave }: MergeViewProps): ReactNode {
  const merge = usePullRequestMerge(pr, { onDone: onLeave });

  return <MergeScreen {...merge} onOpenPullRequest={onLeave} />;
}
