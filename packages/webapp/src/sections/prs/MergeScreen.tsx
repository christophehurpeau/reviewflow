import type { PullRequestDetail, PullRequestEdit } from "@reviewflow/sdk";
import type { MergeStep } from "@reviewflow/ui";
import { ActionButton, Button, Code, InfoMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";

export interface PullRequestToMerge extends Pick<
  PullRequestDetail,
  "baseRef" | "number" | "ownerRepo" | "title"
> {
  step: MergeStep;
}

interface MergeScreenProps {
  target: LinkedPullRequestTarget<PullRequestToMerge>;
  /** must reject on failure: ActionButton renders the message itself */
  onConfirm: (edit: PullRequestEdit) => Promise<void>;
  onReadAgain: () => Promise<void>;
  onOpenPullRequest: () => void;
}

interface MergeStepActionProps extends Omit<MergeScreenProps, "target"> {
  step: MergeStep;
}

function MergeStepAction({
  step,
  onConfirm,
  onReadAgain,
  onOpenPullRequest,
}: MergeStepActionProps): ReactNode {
  if (step.kind === "refused" || step.kind === "computing") {
    return (
      <>
        <InfoMessage>{step.reason}</InfoMessage>
        <View className="flex-row">
          {step.kind === "computing" ? (
            <ActionButton
              expectedDurationMs={1000}
              text="Check again"
              accent="neutral"
              errorToMessage={errorToMessage}
              outcomeOf={() => "neutral"}
              onPress={onReadAgain}
            />
          ) : (
            <Button
              text="Open the pull request"
              accent="neutral"
              onPress={onOpenPullRequest}
            />
          )}
        </View>
      </>
    );
  }

  return (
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
      <View className="flex-row">
        {/* one button for both: a refusal stays shown when the step changes */}
        <ActionButton
          expectedDurationMs={1000}
          text={step.kind === "merge" ? "Merge" : "Enable auto-merge"}
          accent="success"
          errorToMessage={errorToMessage}
          onPress={() => onConfirm(step.edit)}
        />
      </View>
    </>
  );
}

/** Merging acts as the user on github, so it waits for their press. */
export function MergeScreen({
  target,
  ...actions
}: MergeScreenProps): ReactNode {
  return (
    <LinkedPullRequestScreen target={target}>
      {(pr) => (
        <>
          <View className="gap-xs">
            <Text className="font-heading-extrabold text-2xl">{pr.title}</Text>
            <Text className="text-muted">
              <Text className="font-mono text-muted">
                {`${pr.ownerRepo}#${String(pr.number)}`}
              </Text>
              {" into "}
              <Code>{pr.baseRef}</Code>
            </Text>
          </View>
          <MergeStepAction {...actions} step={pr.step} />
        </>
      )}
    </LinkedPullRequestScreen>
  );
}
