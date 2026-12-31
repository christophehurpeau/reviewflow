import type { WorktreeCreationResult } from "@reviewflow/sdk";
import { ActionButton, ConfirmationMessage, WarningMessage } from "alouette";
import { FolderSimplePlusRegularIcon } from "alouette-icons/phosphor-icons/FolderSimplePlus";
import type { ReactNode } from "react";
import { errorToMessage } from "../services/errorToMessage.ts";

export interface CreateWorktreeButtonProps {
  /** resolves once the repository's own setup of a new worktree is done */
  onCreate: () => Promise<void>;
}

export function CreateWorktreeButton({
  onCreate,
}: CreateWorktreeButtonProps): ReactNode {
  return (
    <ActionButton
      // the post-checkout hook often installs the dependencies
      expectedDurationMs={10_000}
      text="Create worktree"
      icon={<FolderSimplePlusRegularIcon />}
      size="sm"
      accent="neutral"
      errorToMessage={errorToMessage}
      onPress={onCreate}
    />
  );
}

export interface WorktreeCreatedNoticeProps {
  created: WorktreeCreationResult;
  onDismiss: () => void;
}

export function WorktreeCreatedNotice({
  created: { path, setupError, hooksSkipped },
  onDismiss,
}: WorktreeCreatedNoticeProps): ReactNode {
  if (setupError !== null) {
    return (
      <WarningMessage dismissIconAriaLabel="Dismiss" onDismiss={onDismiss}>
        {`Created ${path}, but the repository's post-checkout hook failed: ${setupError}`}
      </WarningMessage>
    );
  }
  if (hooksSkipped) {
    return (
      <WarningMessage dismissIconAriaLabel="Dismiss" onDismiss={onDismiss}>
        {`Created ${path}, without a branch. The repository's hooks did not run, as they could run the fork's code: nothing is installed there.`}
      </WarningMessage>
    );
  }
  return (
    <ConfirmationMessage dismissIconAriaLabel="Dismiss" onDismiss={onDismiss}>
      {`Created ${path}.`}
    </ConfirmationMessage>
  );
}
