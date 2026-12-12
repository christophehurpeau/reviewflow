import type { PrHeading } from "@reviewflow/modules";
import { ActionButton, ErrorMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";

export type StartReviewTarget =
  | { status: "loading" }
  | { status: "failed"; error: unknown }
  | { status: "loaded"; pr: PrHeading };

interface StartReviewScreenProps {
  target: StartReviewTarget;
  /** must reject on failure: ActionButton renders the message itself */
  onStartReview: () => Promise<void>;
}

function StartReviewLoading(): ReactNode {
  return (
    <View
      className="items-center gap-m"
      role="status"
      aria-label="Loading the pull request"
    >
      <View className="h-[10px] w-[240px] animate-pulse rounded-sm bg-lowered" />
      <Text className="font-body text-muted">Loading the pull request…</Text>
    </View>
  );
}

interface StartReviewFailedProps {
  error: unknown;
}

function StartReviewFailed({ error }: StartReviewFailedProps): ReactNode {
  return (
    <View className="w-full max-w-[480px] gap-m">
      <Text className="font-heading-extrabold text-2xl">
        Could not start the review
      </Text>
      <ErrorMessage>{errorToMessage(error)}</ErrorMessage>
    </View>
  );
}

interface StartReviewConfirmProps {
  pr: PrHeading;
  onStartReview: () => Promise<void>;
}

/**
 * Starting a review posts a review as the user on github, so it waits for
 * their press: a link alone, which anyone can send, must not act for them.
 */
function StartReviewConfirm({
  pr,
  onStartReview,
}: StartReviewConfirmProps): ReactNode {
  return (
    <View className="w-full max-w-[480px] gap-m">
      <Text className="font-heading-extrabold text-2xl">Start the review</Text>
      <View className="gap-xs">
        <Text className="font-mono text-muted">
          {`${pr.orgLogin}/${pr.repoName}#${String(pr.number)}`}
        </Text>
        <Text className="font-body-bold text-lg">{pr.title}</Text>
      </View>
      <Text className="font-body text-muted">
        Posts a comment saying you started the review, asks for your review
        again, then opens the pull request on github.
      </Text>
      <View className="flex-row">
        <ActionButton
          expectedDurationMs={1000}
          text="Start the review"
          errorToMessage={errorToMessage}
          disabledReason={pr.isClosed ? "This pull request is closed" : null}
          onPress={onStartReview}
        />
      </View>
    </View>
  );
}

/** Reached from a link (the slack home), so it carries no shell. */
export function StartReviewScreen({
  target,
  onStartReview,
}: StartReviewScreenProps): ReactNode {
  return (
    <View className="min-h-screen items-center justify-center bg-screen p-l">
      {(() => {
        if (target.status === "loading") return <StartReviewLoading />;
        if (target.status === "failed") {
          return <StartReviewFailed error={target.error} />;
        }
        return (
          <StartReviewConfirm pr={target.pr} onStartReview={onStartReview} />
        );
      })()}
    </View>
  );
}
