import type {
  PullRequestCheck,
  PullRequestDetail,
  PullRequestDetailResponse,
  PullRequestEdit,
  ReviewflowPrDetail,
} from "@reviewflow/sdk";
import { checksFromReviewflow } from "@reviewflow/sdk";
import {
  Bullet,
  Disclosure,
  ErrorMessage,
  IndeterminateCircularProgress,
  Text,
  View,
  WarningMessage,
} from "alouette";
import { XCircleRegularIcon } from "alouette-icons/phosphor-icons/XCircle";
import type { ReactNode } from "react";
import { useState } from "react";
import {
  usePullRequestDataSource,
  useReviewflowPrRead,
} from "../dataSource.ts";
import { mergeBlockerLines } from "./merge-blockers.ts";
import { CheckLine } from "./pull-request-checks.tsx";
import { PullRequestFiles } from "./pull-request-files.tsx";
import type { ChangesScope } from "./pull-request-files.tsx";
import {
  PullRequestDescription,
  PullRequestTimelineEntries,
  conversationCount,
} from "./pull-request-timeline.tsx";
import { SinceLastReviewLine } from "./since-last-review-line.tsx";

const countText = (count: number, what: string): string =>
  `${String(count)} ${what}`;

const blockingSummary = (failed: number, pending: number): string => {
  if (failed === 0) return countText(pending, "pending");
  if (pending === 0) return countText(failed, "failing");
  return `${countText(failed, "failing")}, ${countText(pending, "pending")}`;
};

/** reviewflow names its failures; their link and description are its stored runs'. */
const failedChecks = (
  { checks }: ReviewflowPrDetail,
  at: string,
): PullRequestCheck[] => {
  const stored =
    checks.checkRuns === null || checks.statuses === null
      ? []
      : checksFromReviewflow(
          { checkRuns: checks.checkRuns, statuses: checks.statuses },
          at,
        ).checks;
  return checks.failedNames.map(
    (name) =>
      stored.find((check) => check.name === name) ?? {
        name,
        outcome: "failed",
        running: false,
        description: null,
        url: null,
      },
  );
};

/**
 * reviewflow's verdict on the checks, not GitHub's raw list: it leaves out
 * the checks allowed to fail, the jobs on hold and its own check, which waits
 * on this very review. Said, not enforced.
 */
function ChecksBlocker({
  pullRequest,
}: {
  pullRequest: PullRequestDetail;
}): ReactNode {
  const read = useReviewflowPrRead(pullRequest);
  // a data source without reviewflow judges no check
  if (read === null) return null;
  if (read.value === null) {
    if (read.error !== null) {
      return (
        <WarningMessage>
          {`reviewflow could not be read: ${read.error}`}
        </WarningMessage>
      );
    }
    return (
      <View className="flex-row items-center gap-xs">
        <IndeterminateCircularProgress
          loading
          expectedDurationMs={1000}
          size="xs"
        />
        <Text className="text-sm text-muted">
          Reading the checks from reviewflow…
        </Text>
      </View>
    );
  }
  const { pr } = read.value;
  if (pr === null) {
    return (
      <WarningMessage>
        reviewflow holds no copy of this pull request: the checks are not judged
        here.
      </WarningMessage>
    );
  }
  const { conclusion, running } = pr.checks;
  if (conclusion !== "failed" && conclusion !== "inProgress") return null;
  const failed = failedChecks(pr, pr.updatedAt);
  return (
    <ErrorMessage>
      <View className="gap-xs">
        <Text className="font-body-bold">
          {`The checks block this review: ${blockingSummary(failed.length, running)}.`}
        </Text>
        {failed.map((check) => (
          <CheckLine key={check.name} check={check} />
        ))}
      </View>
    </ErrorMessage>
  );
}

/**
 * What still refuses the merge, the merge button's reasons one per line, so a
 * reviewer sees them before reading; the checks are `ChecksBlocker`'s. Left
 * out while GitHub computes the mergeability, which the next read settles.
 */
function MergeBlockers({
  pullRequest,
}: {
  pullRequest: PullRequestDetail;
}): ReactNode {
  const reviewflowPr = useReviewflowPrRead(pullRequest)?.value?.pr ?? null;
  if (pullRequest.state !== "open" || pullRequest.mergeState === "unknown") {
    return null;
  }
  const lines = mergeBlockerLines({ pullRequest, reviewflowPr });
  if (lines.length === 0) return null;
  return (
    <WarningMessage>
      <View className="gap-xs">
        <Text className="font-body-bold">
          This pull request cannot be merged yet
        </Text>
        {lines.map((line) => (
          <Bullet key={line} icon={<XCircleRegularIcon />}>
            {line}
          </Bullet>
        ))}
      </View>
    </WarningMessage>
  );
}

const useConversationLabel = (pullRequest: PullRequestDetail): string => {
  const { value } = usePullRequestDataSource().usePart(pullRequest, "timeline");
  return value === null
    ? "Comments and reviews"
    : `Comments and reviews (${String(conversationCount(value.timeline))})`;
};

export interface PullRequestReviewProps {
  detail: PullRequestDetailResponse;
  /** reads the pull request again once GitHub took a change */
  onEdited: (edit: PullRequestEdit) => Promise<void>;
  /** opens the files on the changes since the viewer's last review */
  openSinceLastReview?: boolean;
}

/**
 * The pull request as a reviewer reads it, top to bottom: what still
 * refuses the merge, what the checks still say against it, the description,
 * the conversation folded away, then the files to review.
 */
export function PullRequestReview({
  detail,
  onEdited,
  openSinceLastReview,
}: PullRequestReviewProps): ReactNode {
  const { pullRequest } = detail;
  const conversationLabel = useConversationLabel(pullRequest);
  const [scope, setScope] = useState<ChangesScope>(
    openSinceLastReview ? "since" : "all",
  );
  const [saysSince, setSaysSince] = useState(openSinceLastReview ?? false);
  const chooseScope = (next: ChangesScope): void => {
    setScope(next);
    setSaysSince(false);
  };
  return (
    <View className="gap-l">
      {saysSince ? (
        <SinceLastReviewLine
          pullRequest={pullRequest}
          onShowAll={() => {
            chooseScope("all");
          }}
          onClose={() => {
            setSaysSince(false);
          }}
        />
      ) : null}
      <MergeBlockers pullRequest={pullRequest} />
      <ChecksBlocker pullRequest={pullRequest} />
      <PullRequestDescription detail={detail} onEdited={onEdited} />
      <Disclosure label={conversationLabel}>
        <View className="gap-m">
          <PullRequestTimelineEntries
            conversationOnly
            detail={detail}
            onEdited={onEdited}
          />
        </View>
      </Disclosure>
      <PullRequestFiles
        detail={detail}
        openSinceLastReview={openSinceLastReview}
        requestedScope={scope}
        onRequestScope={chooseScope}
        onChooseReadAs={() => {
          setSaysSince(false);
        }}
        onEdited={onEdited}
      />
    </View>
  );
}
