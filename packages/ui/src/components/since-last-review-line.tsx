import type {
  PullRequestDetail,
  PullRequestFilesResponse,
} from "@reviewflow/sdk";
import { Button, Code, InfoMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { usePullRequestDataSource } from "../dataSource.ts";
import { usePullRequestReviewDraft } from "../services/PullRequestReviewDraftProvider.tsx";

type Opened =
  | { kind: "since"; oid: string }
  | { kind: "unavailable"; reason: string };

/**
 * What a page opened on "since your last review" shows; null when a review in
 * progress holds an older head, which `MovedOnNotice` says.
 */
const openedOn = (
  { viewerLastReview, lastReviewUnread }: PullRequestFilesResponse,
  shownHead: string,
  head: string,
): Opened | null => {
  const unavailable = (why: string): Opened => ({
    kind: "unavailable",
    reason: `All changes are shown: ${why}.`,
  });
  if (lastReviewUnread) {
    return unavailable("GitHub did not give your last review");
  }
  if (viewerLastReview === null) {
    return unavailable("you have no earlier review on this pull request");
  }
  if (viewerLastReview.oid !== shownHead) {
    return { kind: "since", oid: viewerLastReview.oid };
  }
  return shownHead === head
    ? unavailable("nothing was pushed since your last review")
    : null;
};

interface SinceLastReviewLineProps {
  pullRequest: PullRequestDetail;
  onShowAll: () => void;
  onClose: () => void;
}

/** At the top of the review, for the reader who followed a link to it. */
export function SinceLastReviewLine({
  pullRequest,
  onShowAll,
  onClose,
}: SinceLastReviewLineProps): ReactNode {
  const files = usePullRequestDataSource().usePart(pullRequest, "files");
  const { shas } = usePullRequestReviewDraft();
  // decided once, on the first fresh read: a review sent from this page says
  // nothing new about how it was opened
  const [opened, setOpened] = useState<Opened | null>();
  if (
    opened === undefined &&
    shas !== null &&
    files.value !== null &&
    !files.cached
  ) {
    setOpened(openedOn(files.value, shas.head, pullRequest.headSha));
  }

  if (!opened) return null;
  if (opened.kind === "unavailable") {
    return (
      <InfoMessage dismissIconAriaLabel="Dismiss" onDismiss={onClose}>
        {opened.reason}
      </InfoMessage>
    );
  }
  // reviewed since: what the line names is no longer what is shown
  if (files.value?.viewerLastReview?.oid !== opened.oid) return null;
  return (
    <View className="flex-row flex-wrap items-center gap-sm">
      <Text className="text-sm">
        {"Showing changes since your review on "}
        <Code className="text-xs">{opened.oid.slice(0, 7)}</Code>
      </Text>
      <Button
        text="Show all changes"
        accent="neutral"
        variant="tonal"
        size="sm"
        onPress={onShowAll}
      />
    </View>
  );
}
