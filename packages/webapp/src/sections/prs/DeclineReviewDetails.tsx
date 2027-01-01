import { declineReasonMaxLength } from "@reviewflow/modules";
import type { ReviewDecline, ReviewDeclineState } from "@reviewflow/modules";
import {
  Button,
  ConfirmationMessage,
  Form,
  FormField,
  FormValidationError,
  InfoMessage,
  Text,
  TextArea,
  WarningMessage,
  useAction,
} from "alouette";
import type { ActionHandle, FormProps } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";

export const declineErrorToMessage = (error: unknown): string =>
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

type ReasonControl = Parameters<
  FormProps<DeclineReviewFormValues>["render"]
>[0]["control"];

export interface DeclineReviewActions {
  /**
   * `null` once the reason is posted. Must reject on failure, whose message is
   * shown under the button
   */
  onDecline: (reason: string | null) => Promise<void>;
}

interface DeclineReviewFormProps extends DeclineReviewActions {
  /** undefined while it is read */
  state: ReviewDeclineState | undefined;
  render: (params: {
    control: ReasonControl;
    /** the press of `DeclineReviewStepButton` */
    confirm: ActionHandle;
  }) => ReactNode;
}

/** Around the details and their button, wherever each one goes: it renders nothing of its own. */
export function DeclineReviewForm({
  state,
  onDecline,
  render,
}: DeclineReviewFormProps): ReactNode {
  const removeRequest = useAction(() => onDecline(null), {
    expectedDurationMs: 1000,
  });

  return (
    <Form<DeclineReviewFormValues>
      defaultValues={{ reason: "" }}
      render={({ control, requestSubmit, submission }) =>
        render({
          control,
          confirm:
            state === "reason-posted"
              ? removeRequest
              : {
                  ...submission,
                  press: requestSubmit,
                  expectedDurationMs: 1000,
                  reset: () => {},
                },
        })
      }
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

interface DeclineReviewStepProps {
  state: ReviewDeclineState;
  control: ReasonControl;
  messageVariant: "flat" | undefined;
}

function DeclineReviewStep({
  state,
  control,
  messageVariant,
}: DeclineReviewStepProps): ReactNode {
  if (state === "requested-by-name") {
    return (
      <>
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
      </>
    );
  }
  if (state === "reason-posted") {
    return (
      <WarningMessage variant={messageVariant}>
        Your reason is posted, but your review is still requested.
      </WarningMessage>
    );
  }
  if (state === "declined") {
    return (
      <ConfirmationMessage variant={messageVariant}>
        Review declined.
      </ConfirmationMessage>
    );
  }
  return (
    <InfoMessage variant={messageVariant}>
      {nothingToDeclineMessages[state]}
    </InfoMessage>
  );
}

interface DeclineReviewDetailsProps {
  pr: ReviewDecline;
  control: ReasonControl;
  /** `flat` inside a raised surface, as a dialog is */
  messageVariant?: "flat";
}

/** Why it is declined, or why there is nothing to; the pull request's title is the caller's. */
export function DeclineReviewDetails({
  pr,
  control,
  messageVariant,
}: DeclineReviewDetailsProps): ReactNode {
  return (
    <>
      <Text className="font-mono text-muted">
        {`${pr.orgLogin}/${pr.repoName}#${String(pr.number)}`}
      </Text>
      <DeclineReviewStep
        state={pr.state}
        control={control}
        messageVariant={messageVariant}
      />
    </>
  );
}

interface DeclineReviewStepButtonProps {
  state: ReviewDeclineState;
  confirm: ActionHandle;
  onOpenPullRequest: () => void;
}

/** Declining posts the reason as the user on github. */
export function DeclineReviewStepButton({
  state,
  confirm,
  onOpenPullRequest,
}: DeclineReviewStepButtonProps): ReactNode {
  if (state === "requested-by-name") {
    return <Button text="Decline review" action={confirm} />;
  }
  if (state === "reason-posted") {
    return <Button text="Remove the request" action={confirm} />;
  }
  return (
    <Button
      text="Open the pull request"
      accent="neutral"
      onPress={onOpenPullRequest}
    />
  );
}
