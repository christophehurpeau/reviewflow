import type { ReviewRequestAction } from "@reviewflow/modules";
import { ActionErrorMessage, Button, View, useAction } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";

interface ReviewRequestActionsProps {
  /** `owner/repo#1`, to name the buttons: the rows all have the same */
  pullRequest: string;
  /** null: nothing but declining */
  action: ReviewRequestAction | null;
  canDecline: boolean;
  /** must reject on failure: the message shows under the buttons */
  onStartReview: () => Promise<void>;
  onReviewChanges: () => void;
  onDecline: () => void;
}

/**
 * What a row offers on a review asked from the viewer. The whole row opens the
 * pull request, so each button keeps its press.
 */
export function ReviewRequestActions({
  pullRequest,
  action,
  canDecline,
  onStartReview,
  onReviewChanges,
  onDecline,
}: ReviewRequestActionsProps): ReactNode {
  const startReview = useAction(
    (event) => {
      event.stopPropagation();
      return onStartReview();
    },
    { expectedDurationMs: 1000 },
  );

  return (
    <View className="w-full gap-xs">
      <View className="flex-row flex-wrap items-center gap-xs">
        {action === "reviewChanges" ? (
          <Button
            text="Review changes"
            aria-label={`Review changes on ${pullRequest}`}
            size="sm"
            onPress={(event) => {
              event.stopPropagation();
              onReviewChanges();
            }}
          />
        ) : null}
        {action === "startReview" ? (
          <Button
            text="Start review"
            aria-label={`Start review on ${pullRequest}`}
            size="sm"
            action={startReview}
          />
        ) : null}
        {canDecline ? (
          <Button
            text="Decline"
            aria-label={`Decline review on ${pullRequest}`}
            accent="neutral"
            variant="soft"
            size="sm"
            disabled={startReview.state === "loading"}
            onPress={(event) => {
              event.stopPropagation();
              onDecline();
            }}
          />
        ) : null}
      </View>
      {/* the row is already a raised surface */}
      <ActionErrorMessage
        action={startReview}
        errorToMessage={errorToMessage}
        variant="flat"
      />
    </View>
  );
}
