import { ActionButton } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";

interface EnableAutoMergeButtonProps {
  /** must reject on failure: ActionButton renders the message itself */
  onEnableAutoMerge: () => Promise<void>;
}

/**
 * GitHub's auto-merge enabled with the user's own authorization, so GitHub
 * merges in their name with the commit message reviewflow expects.
 */
export function EnableAutoMergeButton({
  onEnableAutoMerge,
}: EnableAutoMergeButtonProps): ReactNode {
  return (
    <ActionButton
      expectedDurationMs={1000}
      text="Enable auto-merge"
      aria-label="Enable auto-merge in your name"
      accent="success"
      size="sm"
      errorToMessage={errorToMessage}
      // the row is already a raised surface, so the failure message is flat
      errorMessageVariant="flat"
      // the whole row opens github, so the button must keep the press
      onPress={(event) => {
        event.stopPropagation();
        return onEnableAutoMerge();
      }}
    />
  );
}
