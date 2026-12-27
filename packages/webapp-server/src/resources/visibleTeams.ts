import type { MongoStores, OrgMember, OrgTeam } from "@reviewflow/core";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { isOrgOwner } from "./requireAuth.ts";

interface OrgMembership {
  user: AuthenticatedWsUser;
  orgMember: OrgMember;
}

const visiblePrivacy = "closed";

const readTeamIds = ({ teams }: OrgMember): number[] =>
  teams.map(({ id }) => id);

/**
 * As on GitHub, a secret team is shown to its members and the owners only. A
 * team not synced since its privacy is stored counts as secret.
 */
export const canSeeTeam = async (
  team: Pick<OrgTeam, "_id" | "privacy">,
  { user, orgMember }: OrgMembership,
): Promise<boolean> =>
  team.privacy === visiblePrivacy ||
  readTeamIds(orgMember).includes(team._id) ||
  (await isOrgOwner(orgMember.org.id, user));

/**
 * The teams of the org the user can see. GitHub is asked for their role only
 * when a team depends on it.
 */
export const readVisibleTeamsCriteria = async (
  mongoStores: Pick<MongoStores, "orgTeams">,
  { user, orgMember }: OrgMembership,
): Promise<Record<string, unknown>> => {
  const orgId = orgMember.org.id;
  const teamIds = readTeamIds(orgMember);
  const hiddenTeam = await mongoStores.orgTeams.findOne({
    "org.id": orgId,
    privacy: { $ne: visiblePrivacy },
    _id: { $nin: teamIds },
  });
  if (hiddenTeam && (await isOrgOwner(orgId, user))) return { "org.id": orgId };
  return {
    "org.id": orgId,
    $or: [{ privacy: visiblePrivacy }, { _id: { $in: teamIds } }],
  };
};
