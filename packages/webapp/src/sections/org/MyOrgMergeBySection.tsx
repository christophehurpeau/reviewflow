import type { AppliedMergeBy, MergeBy } from "@reviewflow/modules";
import { pickMergeBy } from "@reviewflow/modules";
import type { ReactNode } from "react";
import { MergeBySection } from "#/components/merge-by-section.tsx";
import { reviewflowName } from "#/reviewflowName.ts";

const mergerOf = (mergeBy: MergeBy | undefined): string =>
  mergeBy === "self"
    ? "always merged by you"
    : `${reviewflowName} merges for you`;

interface AppliedIn {
  applied: AppliedMergeBy | undefined;
  orgLogin: string;
}

const originOf = ({ applied, orgLogin }: AppliedIn): string => {
  if (!applied) return `nothing is chosen, by you or by ${orgLogin}`;
  if (applied.source === "org-member") return `your choice for ${orgLogin}`;
  if (applied.source === "user") return "your preferences in Settings";
  return `the default of ${orgLogin}`;
};

const notChosenDescriptionOf = ({ applied, orgLogin }: AppliedIn): string => {
  if (!applied) {
    return `Your preferences in Settings choose nothing and ${orgLogin} has no default: ${mergerOf(undefined)}.`;
  }
  if (applied.source === "user") {
    return `Your preferences in Settings apply: ${mergerOf(applied.mergeBy)}.`;
  }
  return `Your preferences in Settings choose nothing, so the default of ${orgLogin} applies: ${mergerOf(applied.mergeBy)}.`;
};

interface MyOrgMergeBySectionProps {
  orgLogin: string;
  /** the viewer's choice in the org; absent = not chosen */
  myMergeBy: MergeBy | undefined;
  /** the viewer's choice for every org; absent = not chosen */
  userMergeBy: MergeBy | undefined;
  /** absent = the org has no default */
  orgDefaultMergeBy: MergeBy | undefined;
  onSetMyMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

export function MyOrgMergeBySection({
  orgLogin,
  myMergeBy,
  userMergeBy,
  orgDefaultMergeBy,
  onSetMyMergeBy,
}: MyOrgMergeBySectionProps): ReactNode {
  const withoutMyChoice = pickMergeBy({
    orgMember: undefined,
    user: userMergeBy,
    orgDefault: orgDefaultMergeBy,
  });
  const applied = pickMergeBy({
    orgMember: myMergeBy,
    user: userMergeBy,
    orgDefault: orgDefaultMergeBy,
  });

  return (
    <MergeBySection
      title={`My merges in ${orgLogin}`}
      intro={`Who merges a pull request of ${orgLogin} when you ask for it to be merged automatically.`}
      audience="me"
      applies={{
        value: mergerOf(applied?.mergeBy),
        origin: originOf({ applied, orgLogin }),
      }}
      notChosen={{
        label: `Not chosen for ${orgLogin}`,
        description: notChosenDescriptionOf({
          applied: withoutMyChoice,
          orgLogin,
        }),
      }}
      mergeBy={myMergeBy}
      onSetMergeBy={onSetMyMergeBy}
    />
  );
}
