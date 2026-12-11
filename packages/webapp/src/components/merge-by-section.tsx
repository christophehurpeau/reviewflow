import type { MergeBy } from "@reviewflow/modules";
import { ErrorMessage, RadioCard, RadioCardGroup, Text } from "alouette";
import type { ReactNode } from "react";
import { useId, useState } from "react";
import { ListSection } from "#/components/list-section.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import { reviewflowName } from "#/reviewflowName.ts";

const notChosenValue = "default";

const toMergeBy = (value: string): MergeBy | null =>
  value === "reviewflow" || value === "self" ? value : null;

/** whose merges the choice decides: the viewer's own, or an org's members' */
export type MergeByAudience = "members" | "me";

interface MergeByOptionTexts {
  label: string;
  description: string;
}

interface MergeByCardProps {
  audience: MergeByAudience;
}

function ReviewflowMergesCard({ audience }: MergeByCardProps): ReactNode {
  if (audience === "me") {
    return (
      <RadioCard
        value="reviewflow"
        label={`${reviewflowName} can merge for me`}
        description={`When you add the automerge label or check the automerge box, ${reviewflowName} merges the pull request, or enables auto-merge, in its own name: GitHub shows ${reviewflowName} as the one who merged, and the commit credits the authors of the pull request's commits, or you as the approver of a bot pull request.`}
      />
    );
  }
  return (
    <RadioCard
      value="reviewflow"
      label={`${reviewflowName} merges for members`}
      description={`When a member who chose nothing adds the automerge label or checks the automerge box, ${reviewflowName} merges the pull request, or enables auto-merge, in its own name, crediting the authors of the pull request's commits, or the approvers of a bot pull request.`}
    />
  );
}

function SelfMergesCard({ audience }: MergeByCardProps): ReactNode {
  if (audience === "me") {
    return (
      <RadioCard
        value="self"
        label="Always merged by me"
        description={`The automerge label and checkbox no longer trigger a merge for you: ${reviewflowName} removes them and comments with how to merge. The reviewflow app (npx @reviewflow/app) enables auto-merge in your name with the right commit message, with nothing to copy. Copying the commit message only matters when you enable auto-merge from GitHub.`}
      />
    );
  }
  return (
    <RadioCard
      value="self"
      label="Members merge themselves"
      description={`For members who chose nothing, the automerge label and checkbox no longer trigger a merge: ${reviewflowName} removes them and comments with how to merge, or the member enables auto-merge from the reviewflow app (npx @reviewflow/app).`}
    />
  );
}

interface MergeBySectionProps {
  title: string;
  intro: string;
  audience: MergeByAudience;
  /** the first card: what applies while nothing is chosen here */
  notChosen: MergeByOptionTexts;
  /** absent = not chosen */
  mergeBy: MergeBy | undefined;
  /** the viewer cannot change it: `note` says why */
  disabled?: boolean;
  note?: string;
  onSetMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

export function MergeBySection({
  title,
  intro,
  audience,
  notChosen,
  mergeBy,
  disabled = false,
  note,
  onSetMergeBy,
}: MergeBySectionProps): ReactNode {
  const labelId = useId();
  const [error, setError] = useState<unknown>();

  return (
    <ListSection title={title}>
      <Text nativeID={labelId} className="text-sm text-muted">
        {intro}
      </Text>
      {error ? <ErrorMessage>{errorToMessage(error)}</ErrorMessage> : null}
      <RadioCardGroup
        aria-labelledby={labelId}
        value={mergeBy ?? notChosenValue}
        disabled={disabled}
        onValueChange={(value) => {
          setError(undefined);
          onSetMergeBy(toMergeBy(value)).catch(setError);
        }}
      >
        <RadioCard
          value={notChosenValue}
          label={notChosen.label}
          description={notChosen.description}
        />
        <ReviewflowMergesCard audience={audience} />
        <SelfMergesCard audience={audience} />
      </RadioCardGroup>
      {note ? <Text className="text-sm text-muted">{note}</Text> : null}
    </ListSection>
  );
}
