import type { PullRequestDoneAction, PullRequestRef } from "@reviewflow/sdk";
import {
  ActionErrorMessage,
  Button,
  DecisionBar,
  ErrorMessage,
  Modal,
  View,
} from "alouette";
import type { ActionHandle } from "alouette";
import type { ReactElement, ReactNode } from "react";
import { errorToMessage } from "../services/errorToMessage.ts";
import type { PullRequestTarget } from "./use-confirm-edit.ts";
import type { PullRequestConfirmDataSource } from "./use-pull-request-to-confirm.ts";

/** What the dialog of a row's action is given by the list. */
export interface PullRequestActionDialogProps {
  /** as the row shows it */
  pr: PullRequestRef & { title: string };
  dataSource: PullRequestConfirmDataSource;
  visible: boolean;
  onClose: () => void;
  /** the action succeeded: closes too */
  onDone: (action: PullRequestDoneAction) => void;
  onOpenPullRequest: () => void;
}

interface PullRequestDialogProps<PullRequest> {
  /** the pull request's, as its row shows it */
  title: string;
  target: PullRequestTarget<PullRequest>;
  visible: boolean;
  confirm: ActionHandle;
  confirmErrorToMessage?: (error: unknown) => string;
  /** the button's place while loading */
  loadingButton: ReactElement;
  renderDetails: (pr: PullRequest) => ReactNode;
  renderButton: (pr: PullRequest) => ReactElement;
  onClose: () => void;
}

/** Confirms one action on a pull request, above the list it was asked from. */
export function PullRequestDialog<PullRequest>({
  title,
  target,
  visible,
  confirm,
  confirmErrorToMessage = errorToMessage,
  loadingButton,
  renderDetails,
  renderButton,
  onClose,
}: PullRequestDialogProps<PullRequest>): ReactNode {
  const isPending = confirm.state === "loading";
  const dismiss = (): void => {
    // closed, the outcome of an edit on its way would show nowhere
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
            target.status === "loading"
              ? loadingButton
              : renderButton(target.pr)
          }
          onDismiss={dismiss}
        />
        <ActionErrorMessage
          action={confirm}
          errorToMessage={confirmErrorToMessage}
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
        {target.status === "loaded" ? renderDetails(target.pr) : null}
      </View>
    </Modal>
  );
}
