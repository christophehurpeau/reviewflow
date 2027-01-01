import { ActionErrorMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";
import type { MergeActions, PullRequestToMerge } from "./MergeDetails.tsx";
import { MergeDetails, MergeStepButton } from "./MergeDetails.tsx";
import { useConfirmEdit } from "./useConfirmEdit.ts";

interface MergeScreenProps extends MergeActions {
  target: LinkedPullRequestTarget<PullRequestToMerge>;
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
