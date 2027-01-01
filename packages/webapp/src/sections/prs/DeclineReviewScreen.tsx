import { declineReasonMaxLength } from "@reviewflow/modules";
import type {
  PrHeading,
  ReviewDecline,
  ReviewDeclineState,
} from "@reviewflow/modules";
import {
  ActionButton,
  Button,
  ConfirmationMessage,
  DecisionBar,
  Form,
  FormField,
  FormSubmitButton,
  FormValidationError,
  InfoMessage,
  Text,
  TextArea,
  View,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";

const openPullRequestText = "Open the pull request";

const submitErrorToMessage = (error: unknown): string =>
  error instanceof FormValidationError
    ? "Please fix the errors above."
    : errorToMessage(error);

const validateReason = (reason: string): string | undefined => {
  const { length } = reason.trim();
  if (length === 0) return "A reason is required.";
  return length > declineReasonMaxLength
    ? `${declineReasonMaxLength} characters at most.`
    : undefined;
};

interface DeclineReviewFormValues {
  reason: string;
}

interface DeclineReviewActions {
  /**
   * `null` once the reason is posted. Must reject on failure: the button
   * renders the message itself
   */
  onDecline: (reason: string | null) => Promise<void>;
  onOpenPullRequest: () => void;
}

function DeclineReviewForm({
  onDecline,
  onOpenPullRequest,
}: DeclineReviewActions): ReactNode {
  return (
    <Form<DeclineReviewFormValues>
      defaultValues={{ reason: "" }}
      render={({ control, submit, submission }) => (
        <View className="gap-m">
          <FormField
            control={control}
            name="reason"
            label="Reason"
            required="A reason is required."
            validate={validateReason}
            render={({ field, labelId, describedBy, invalid, required }) => (
              <TextArea
                ref={field.ref}
                value={field.value}
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                aria-required={required}
                invalid={invalid}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
          <Text className="text-muted">
            Posted as your comment on the pull request.
          </Text>
          <DecisionBar
            dismissText={openPullRequestText}
            primary={
              <FormSubmitButton
                expectedDurationMs={1000}
                label="Decline review"
                errorToMessage={submitErrorToMessage}
                submission={submission}
                onPress={submit}
              />
            }
            onDismiss={onOpenPullRequest}
          />
        </View>
      )}
      onSubmit={({ reason }) => onDecline(reason.trim())}
    />
  );
}

const nothingToDeclineMessages: Record<
  Exclude<
    ReviewDeclineState,
    "declined" | "reason-posted" | "requested-by-name"
  >,
  string
> = {
  closed: "This pull request is closed.",
  "not-requested": "Your review is not requested.",
  "requested-by-team":
    "Your team's review is requested, you cannot decline it alone.",
  reviewed: "You already reviewed this pull request.",
};

interface DeclineReviewStepProps extends DeclineReviewActions {
  state: ReviewDeclineState;
}

function DeclineReviewStep({
  state,
  onDecline,
  onOpenPullRequest,
}: DeclineReviewStepProps): ReactNode {
  if (state === "requested-by-name") {
    return (
      <DeclineReviewForm
        onDecline={onDecline}
        onOpenPullRequest={onOpenPullRequest}
      />
    );
  }

  if (state === "reason-posted") {
    return (
      <>
        <WarningMessage>
          Your reason is posted, but your review is still requested.
        </WarningMessage>
        <DecisionBar
          dismissText={openPullRequestText}
          primary={
            <ActionButton
              expectedDurationMs={1000}
              text="Remove the request"
              errorToMessage={errorToMessage}
              onPress={() => onDecline(null)}
            />
          }
          onDismiss={onOpenPullRequest}
        />
      </>
    );
  }

  return (
    <>
      {state === "declined" ? (
        <ConfirmationMessage>Review declined.</ConfirmationMessage>
      ) : (
        <InfoMessage>{nothingToDeclineMessages[state]}</InfoMessage>
      )}
      <View className="flex-row">
        <Button
          text={openPullRequestText}
          accent="neutral"
          onPress={onOpenPullRequest}
        />
      </View>
    </>
  );
}

interface DeclineReviewScreenProps extends Pick<
  DeclineReviewActions,
  "onDecline"
> {
  target: LinkedPullRequestTarget<ReviewDecline>;
  onOpenPullRequest: (pr: PrHeading) => void;
}

/** Declining posts the reason as the user on github. */
export function DeclineReviewScreen({
  target,
  onDecline,
  onOpenPullRequest,
}: DeclineReviewScreenProps): ReactNode {
  return (
    <LinkedPullRequestScreen target={target}>
      {(pr) => (
        <>
          <View className="gap-xs">
            <Text className="font-heading-extrabold text-2xl">{pr.title}</Text>
            <Text className="font-mono text-muted">
              {`${pr.orgLogin}/${pr.repoName}#${String(pr.number)}`}
            </Text>
          </View>
          <DeclineReviewStep
            state={pr.state}
            onDecline={onDecline}
            onOpenPullRequest={() => {
              onOpenPullRequest(pr);
            }}
          />
        </>
      )}
    </LinkedPullRequestScreen>
  );
}
