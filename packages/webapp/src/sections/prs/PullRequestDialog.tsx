import type { PrSummary, PullRequestAddress } from "@reviewflow/modules";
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
import { errorToMessage } from "#/errorToMessage.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";

/** What a dialog is given of the row it was opened from. */
export type RowPullRequest = PullRequestAddress &
  Pick<PrSummary, "_id" | "headSha" | "title">;

/** What the dialog of a row's action is given by the list. */
export interface RowDialogProps {
  /** as the row shows it */
  pr: RowPullRequest;
  visible: boolean;
  onClose: () => void;
  onOpenPullRequest: () => void;
}

interface PullRequestDialogProps<PullRequest> {
  /** the pull request's, as its row shows it */
  title: string;
  target: LinkedPullRequestTarget<PullRequest>;
  visible: boolean;
  confirm: ActionHandle;
  confirmErrorToMessage?: (error: unknown) => string;
  /** the button's place while loading */
  loadingButton: ReactElement;
  renderDetails: (pr: PullRequest) => ReactNode;
  renderButton: (pr: PullRequest) => ReactElement;
  onClose: () => void;
}

/** Confirms one action on a pull request, as `LinkedPullRequestScreen` does in a page. */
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
