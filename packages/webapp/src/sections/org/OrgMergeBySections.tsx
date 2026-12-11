import type { MergeBy, OrgMergeByPolicy } from "@reviewflow/modules";
import type { ReactNode } from "react";
import { Columns } from "#/components/columns.tsx";
import { MergeBySection } from "#/components/merge-by-section.tsx";
import { reviewflowName } from "#/reviewflowName.ts";

interface OrgMergeBySectionsProps {
  orgLogin: string;
  /** the viewer's choice in the org; absent = not chosen */
  myMergeBy: MergeBy | undefined;
  policy: OrgMergeByPolicy;
  onSetMyMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
  onSetOrgMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

export function OrgMergeBySections({
  orgLogin,
  myMergeBy,
  policy,
  onSetMyMergeBy,
  onSetOrgMergeBy,
}: OrgMergeBySectionsProps): ReactNode {
  return (
    <Columns>
      <MergeBySection
        title={`My merges in ${orgLogin}`}
        intro={`Who merges a pull request of ${orgLogin} when you ask for it to be merged automatically.`}
        audience="me"
        notChosen={{
          label: `Not chosen for ${orgLogin}`,
          description: `Your choice in your user settings applies. Without one, the default of ${orgLogin} applies, and without a default, ${reviewflowName} merges for you.`,
        }}
        mergeBy={myMergeBy}
        onSetMergeBy={onSetMyMergeBy}
      />
      <MergeBySection
        title={`Default merges in ${orgLogin}`}
        intro={`Who merges for the members of ${orgLogin} who chose nothing, neither here nor in their user settings.`}
        audience="members"
        notChosen={{
          label: "No default",
          description: `${reviewflowName} merges in its own name for members who chose nothing.`,
        }}
        mergeBy={policy.mergeBy}
        disabled={!policy.viewerIsOwner}
        note={
          policy.viewerIsOwner
            ? undefined
            : `Only an owner of ${orgLogin} can change this.`
        }
        onSetMergeBy={onSetOrgMergeBy}
      />
    </Columns>
  );
}
