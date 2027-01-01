import type { PrSummary, PullRequestAddress } from "@reviewflow/modules";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  ActionErrorMessage,
  Button,
  DecisionBar,
  ErrorMessage,
  Modal,
  View,
} from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import { queryClient } from "#/sections/pull-request/pullRequestQueries.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type { MergeActions, PullRequestToMerge } from "./MergeDetails.tsx";
import {
  MergeDetails,
  MergeStepButton,
  useConfirmMerge,
} from "./MergeDetails.tsx";
import { usePullRequestMerge } from "./usePullRequestMerge.ts";

interface MergeDialogContentProps extends MergeActions {
  /** the pull request's, as its row shows it */
  title: string;
  target: LinkedPullRequestTarget<PullRequestToMerge>;
  visible: boolean;
  onClose: () => void;
}

/** Everything but where its data comes from, which a story replaces. */
export function MergeDialogContent({
  title,
  target,
  visible,
  onClose,
  onConfirm,
  ...actions
}: MergeDialogContentProps): ReactNode {
  const confirm = useConfirmMerge(target, onConfirm);
  const isPending = confirm.state === "loading";
  const dismiss = (): void => {
    // closed, the outcome of a merge on its way would show nowhere
    if (!isPending) onClose();
  };

  const footer =
    target.status === "failed" ? (
      <DecisionBar primary={<Button text="Close" onPress={dismiss} />} />
    ) : (
      <View className="w-full gap-sm">
        <DecisionBar
          dismissDisabled={isPending}
          primary={
            target.status === "loading" ? (
              <Button disabled text="Merge" accent="success" />
            ) : (
              <MergeStepButton
                {...actions}
                step={target.pr.step}
                confirm={confirm}
              />
            )
          }
          onDismiss={dismiss}
        />
        <ActionErrorMessage
          action={confirm}
          errorToMessage={errorToMessage}
          variant="flat"
        />
      </View>
    );

  return (
    <Modal visible={visible} title={title} footer={footer} onClose={dismiss}>
      <View className="gap-m">
        {target.status === "loading" ? (
          <View
            role="status"
            aria-label="Loading the pull request"
            className="gap-m"
          >
            <View className="skeleton h-[20px] w-[240px]" />
            <View className="skeleton h-[44px]" />
          </View>
        ) : null}
        {target.status === "failed" ? (
          <ErrorMessage variant="flat">
            {errorToMessage(target.error)}
          </ErrorMessage>
        ) : null}
        {target.status === "loaded" ? (
          <MergeDetails pr={target.pr} messageVariant="flat" />
        ) : null}
      </View>
    </Modal>
  );
}

interface MergeDialogProps {
  /** as its row shows it: only that head is merged */
  pr: PullRequestAddress & Pick<PrSummary, "headSha" | "title">;
  visible: boolean;
  onClose: () => void;
  onOpenPullRequest: () => void;
}

function MergeDialogOfPullRequest({
  pr,
  visible,
  onClose,
  onOpenPullRequest,
}: MergeDialogProps): ReactNode {
  const merge = usePullRequestMerge(pr, {
    onDone: onClose,
    shownHeadSha: pr.headSha,
    // closed, it stays mounted to fade out
    isReading: visible,
  });

  return (
    <MergeDialogContent
      {...merge}
      title={pr.title}
      visible={visible}
      onClose={onClose}
      onOpenPullRequest={onOpenPullRequest}
    />
  );
}

/**
 * Confirms a merge asked from a list. Render it above the list: the row can
 * leave while it is open. Mounted, it reads the pull request from GitHub.
 */
export function MergeDialog(props: MergeDialogProps): ReactNode {
  return (
    <QueryClientProvider client={queryClient}>
      <MergeDialogOfPullRequest {...props} />
    </QueryClientProvider>
  );
}
