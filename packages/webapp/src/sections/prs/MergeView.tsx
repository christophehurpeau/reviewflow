import type { PrHeading } from "@reviewflow/modules";
import { usePullRequestMerge } from "@reviewflow/ui";
import type { ReactNode } from "react";
import { MergeScreen } from "./MergeScreen.tsx";
import { pullRequestRefOf } from "./pullRequestRefOf.ts";
import { useLinkedPullRequestDataSource } from "./useLinkedPullRequestDataSource.ts";

interface MergeViewProps {
  pr: PrHeading;
  onLeave: () => void;
}

export function MergeView({ pr, onLeave }: MergeViewProps): ReactNode {
  const dataSource = useLinkedPullRequestDataSource();
  const merge = usePullRequestMerge(pullRequestRefOf(pr), {
    dataSource,
    onDone: onLeave,
  });

  return <MergeScreen {...merge} onOpenPullRequest={onLeave} />;
}
