import type { PullRequestDetail, PullRequestEdit } from "@reviewflow/sdk";
import type { MergeStep } from "@reviewflow/ui";
import {
  ActionButton,
  Button,
  Code,
  InfoMessage,
  Text,
  View,
  useAction,
} from "alouette";
import type { ActionHandle } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";

export interface PullRequestToMerge extends Pick<
  PullRequestDetail,
  "baseRef" | "number" | "ownerRepo" | "title"
> {
  step: MergeStep;
}

export interface MergeActions {
  /** must reject on failure, whose message is shown under the button */
  onConfirm: (edit: PullRequestEdit) => Promise<void>;
  onReadAgain: () => Promise<void>;
  onOpenPullRequest: () => void;
}

interface MergeDetailsProps {
  pr: PullRequestToMerge;
  /** `flat` inside a raised surface, as a dialog is */
  messageVariant?: "flat";
}

/** What is merged where, and what to know before; its title is the caller's. */
export function MergeDetails({
  pr,
  messageVariant,
}: MergeDetailsProps): ReactNode {
  const { step } = pr;
  return (
    <>
      <Text className="text-muted">
        <Text className="font-mono text-muted">
          {`${pr.ownerRepo}#${String(pr.number)}`}
        </Text>
        {" into "}
        <Code>{pr.baseRef}</Code>
      </Text>
      {step.kind === "refused" || step.kind === "computing" ? (
        <InfoMessage variant={messageVariant}>{step.reason}</InfoMessage>
      ) : (
        <>
          {step.commitTitle === null ? null : (
            <View className="gap-xxs">
              <Text className="text-sm text-muted">Commit message</Text>
              <Text className="font-mono">{step.commitTitle}</Text>
            </View>
          )}
          {step.note === null ? null : (
            <Text className="text-muted">{step.note}</Text>
          )}
        </>
      )}
    </>
  );
}

/**
 * The press of `MergeStepButton`, merging or enabling the auto-merge. Its
 * rejection is for an `ActionErrorMessage` under the button's whole row.
 */
export const useConfirmMerge = (
  target: LinkedPullRequestTarget<PullRequestToMerge>,
  onConfirm: MergeActions["onConfirm"],
): ActionHandle =>
  useAction(
    async () => {
      if (target.status !== "loaded" || !("edit" in target.pr.step)) return;
      await onConfirm(target.pr.step.edit);
    },
    { expectedDurationMs: 1000 },
  );

interface MergeStepButtonProps extends Omit<MergeActions, "onConfirm"> {
  step: MergeStep;
  /** from `useConfirmMerge` */
  confirm: ActionHandle;
}

/** Merging acts as the user on github, so it waits for their press. */
export function MergeStepButton({
  step,
  confirm,
  onReadAgain,
  onOpenPullRequest,
}: MergeStepButtonProps): ReactNode {
  if (step.kind === "refused") {
    return (
      <Button
        text="Open the pull request"
        accent="neutral"
        onPress={onOpenPullRequest}
      />
    );
  }
  if (step.kind === "computing") {
    return (
      <ActionButton
        expectedDurationMs={1000}
        text="Check again"
        accent="neutral"
        errorToMessage={errorToMessage}
        outcomeOf={() => "neutral"}
        onPress={onReadAgain}
      />
    );
  }
  return (
    <Button
      text={step.kind === "merge" ? "Merge" : "Enable auto-merge"}
      accent="success"
      action={confirm}
    />
  );
}
