import type {
  MergeActions,
  PullRequestTarget,
  PullRequestToMerge,
} from "@reviewflow/ui";
import { MergeDetails, MergeStepButton, useConfirmEdit } from "@reviewflow/ui";
import { ActionErrorMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";

interface MergeScreenProps extends MergeActions {
  target: PullRequestTarget<PullRequestToMerge>;
}

export function MergeScreen({
  target,
  onConfirm,
  ...actions
}: MergeScreenProps): ReactNode {
  const confirm = useConfirmEdit(target, onConfirm);

  return (
    <LinkedPullRequestScreen target={target}>
      {(pr) => (
        <>
          <Text className="font-heading-extrabold text-2xl">{pr.title}</Text>
          <MergeDetails pr={pr} />
          <View className="flex-row">
            <MergeStepButton {...actions} step={pr.step} confirm={confirm} />
          </View>
          <ActionErrorMessage
            action={confirm}
            errorToMessage={errorToMessage}
          />
        </>
      )}
    </LinkedPullRequestScreen>
  );
}
