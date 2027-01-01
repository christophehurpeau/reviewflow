import {
  ActionErrorMessage,
  Button,
  ExternalLinkButton,
  View,
  useAction,
} from "alouette";
import type { ReactNode } from "react";
import type { GestureResponderEvent } from "react-native";
import { errorToMessage } from "../services/errorToMessage.ts";

export type ReviewRequestAction = "reviewChanges" | "startReview";

/** `href`: where it is declined, outside the app */
export type ReviewDeclineAction = { href: string } | { onPress: () => void };

interface DeclineButtonProps {
  pullRequest: string;
  decline: ReviewDeclineAction;
  disabled: boolean;
}

function DeclineButton({
  pullRequest,
  decline,
  disabled,
}: DeclineButtonProps): ReactNode {
  const ariaLabel = `Decline review on ${pullRequest}`;
  if ("href" in decline) {
    return (
      <ExternalLinkButton
        href={decline.href}
        text="Decline"
        aria-label={ariaLabel}
        accent="neutral"
        variant="soft"
        size="sm"
        disabled={disabled}
        onPress={(event: GestureResponderEvent) => {
          event.stopPropagation();
        }}
      />
    );
  }
  return (
    <Button
      text="Decline"
      aria-label={ariaLabel}
      accent="neutral"
      variant="soft"
      size="sm"
      disabled={disabled}
      onPress={(event) => {
        event.stopPropagation();
        decline.onPress();
      }}
    />
  );
}

export interface ReviewRequestActionsProps {
  /** `owner/repo#1`, to name the buttons: the rows all have the same */
  pullRequest: string;
  /** null: nothing but declining */
  action: ReviewRequestAction | null;
  /** null: it cannot be declined */
  decline: ReviewDeclineAction | null;
  /** must reject on failure: the message shows under the buttons */
  onStartReview: () => Promise<void>;
  onReviewChanges: () => void;
}

/**
 * What a row offers on a review asked from the viewer. The whole row opens the
 * pull request, so each button keeps its press.
 */
export function ReviewRequestActions({
  pullRequest,
  action,
  decline,
  onStartReview,
  onReviewChanges,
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
        {decline === null ? null : (
          <DeclineButton
            pullRequest={pullRequest}
            decline={decline}
            disabled={startReview.state === "loading"}
          />
        )}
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
