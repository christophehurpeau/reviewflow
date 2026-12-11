import type { MergeBy } from "@reviewflow/modules";
import { ErrorMessage, RadioCard, RadioCardGroup, Text } from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { ListSection } from "#/components/list-section.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import { reviewflowName } from "#/reviewflowName.ts";

const labelId = "merge-by";
const notChosenValue = "default";

const toMergeBy = (value: string): MergeBy | null =>
  value === "reviewflow" || value === "self" ? value : null;

interface MergeBySectionProps {
  /** absent = not chosen */
  mergeBy: MergeBy | undefined;
  onSetMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

export function MergeBySection({
  mergeBy,
  onSetMergeBy,
}: MergeBySectionProps): ReactNode {
  const [error, setError] = useState<unknown>();

  return (
    <ListSection title="Merges">
      <Text nativeID={labelId} className="text-sm text-muted">
        Who merges a pull request when you ask for it to be merged
        automatically.
      </Text>
      {error ? <ErrorMessage>{errorToMessage(error)}</ErrorMessage> : null}
      <RadioCardGroup
        aria-labelledby={labelId}
        value={mergeBy ?? notChosenValue}
        onValueChange={(value) => {
          setError(undefined);
          onSetMergeBy(toMergeBy(value)).catch(setError);
        }}
      >
        <RadioCard
          value={notChosenValue}
          label={`Default: ${reviewflowName} merges for me`}
          description={`Nothing chosen yet, so it works like the next option: when you add the automerge label or check the automerge box, ${reviewflowName} merges the pull request in its own name.`}
        />
        <RadioCard
          value="reviewflow"
          label={`${reviewflowName} can merge for me`}
          description={`When you add the automerge label or check the automerge box, ${reviewflowName} merges the pull request, or enables auto-merge, in its own name: GitHub shows ${reviewflowName} as the one who merged.`}
        />
        <RadioCard
          value="self"
          label="Always merged by me"
          description={`The automerge label and checkbox no longer trigger a merge for you: ${reviewflowName} removes them and comments with how to merge. The reviewflow app (npx @reviewflow/app) enables auto-merge in your name with the right commit title, with nothing to copy. Copying the commit title only matters when you enable auto-merge from GitHub.`}
        />
      </RadioCardGroup>
    </ListSection>
  );
}
