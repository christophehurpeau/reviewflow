import type { MergeBy } from "./UsersService.ts";

export type MergeBySource = "org-default" | "org-member" | "user";

export interface MergeByChoices {
  orgMember: MergeBy | undefined;
  user: MergeBy | undefined;
  orgDefault: MergeBy | undefined;
}

export interface AppliedMergeBy {
  mergeBy: MergeBy;
  source: MergeBySource;
}

/**
 * The choice that applies to a member's merges in an org, from the most
 * specific to the least. Undefined = nothing chosen anywhere, reviewflow
 * merges in its own name.
 */
export const pickMergeBy = ({
  orgMember,
  user,
  orgDefault,
}: MergeByChoices): AppliedMergeBy | undefined => {
  if (orgMember) return { mergeBy: orgMember, source: "org-member" };
  if (user) return { mergeBy: user, source: "user" };
  if (orgDefault) return { mergeBy: orgDefault, source: "org-default" };
  return undefined;
};
