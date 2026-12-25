import type { PrSummary } from "@reviewflow/modules";
import { ActionButton, ActionSplitButton, SplitButtonOption } from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { errorToMessage } from "#/errorToMessage.ts";

interface EnableAutoMergeButtonProps {
  /** `null`: no choice of `[skip ci]`; `on`: nothing else can be enabled */
  skipCi: PrSummary["autoMergeSkipCi"];
  /** must reject on failure: the button renders the message itself */
  onEnableAutoMerge: (options: { withSkipCi: boolean }) => Promise<void>;
}

/**
 * GitHub's auto-merge enabled with the user's own authorization, so GitHub
 * merges in their name with the commit message reviewflow expects. With a
 * skip-ci label in the account, the menu picks whether that message has
 * `[skip ci]`; once the label is on the pull request it always does.
 */
export function EnableAutoMergeButton({
  skipCi,
  onEnableAutoMerge,
}: EnableAutoMergeButtonProps): ReactNode {
  const [chosen, setChosen] = useState("default");

  if (skipCi === null) {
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
          return onEnableAutoMerge({ withSkipCi: false });
        }}
      />
    );
  }

  const isOn = skipCi === "on";
  return (
    <ActionSplitButton
      expectedDurationMs={1000}
      menuLabel="Auto-merge commit message"
      value={isOn ? "skipCi" : chosen}
      accent="success"
      size="sm"
      errorToMessage={errorToMessage}
      errorMessageVariant="flat"
      onValueChange={setChosen}
      onPress={(value) => onEnableAutoMerge({ withSkipCi: value === "skipCi" })}
    >
      <SplitButtonOption
        value="default"
        label="Enable auto-merge"
        description={
          isOn
            ? "This pull request asks for [skip ci]."
            : "GitHub merges in your name once nothing blocks."
        }
        disabled={isOn}
      />
      <SplitButtonOption
        value="skipCi"
        label="Enable auto-merge [skip ci]"
        description={
          isOn
            ? "GitHub merges in your name, with [skip ci] in the commit message."
            : "Adds the skip-ci label first, for [skip ci] in the commit message."
        }
      />
    </ActionSplitButton>
  );
}
