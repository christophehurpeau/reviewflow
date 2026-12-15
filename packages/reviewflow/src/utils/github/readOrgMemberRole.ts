export type OrgMemberRole = "admin" | "member";

export interface OrgMembershipOctokit {
  rest: {
    orgs: {
      getMembershipForUser: (params: {
        org: string;
        username: string;
      }) => Promise<{
        data: {
          state: string;
          role: string;
          user?: { id: bigint | number } | null;
        };
      }>;
    };
  };
}

interface ReadOrgMemberRoleParams {
  orgLogin: string;
  userId: number;
  userLogin: string;
}

const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "status" in error &&
  error.status === 404;

/**
 * Read live from github: it gates org-wide settings, and the synced members
 * carry no role. GitHub reads the membership by login, which another account
 * can hold since: the role counts only for `userId`. `null`: not an active
 * member.
 */
export const readOrgMemberRole = (
  octokit: OrgMembershipOctokit,
  { orgLogin, userId, userLogin }: ReadOrgMemberRoleParams,
): Promise<OrgMemberRole | null> =>
  octokit.rest.orgs
    .getMembershipForUser({ org: orgLogin, username: userLogin })
    .then(({ data }): OrgMemberRole | null => {
      if (data.state !== "active") return null;
      if (Number(data.user?.id) !== userId) return null;
      return data.role === "admin" ? "admin" : "member";
    })
    .catch((error: unknown) => {
      if (isNotFound(error)) return null;
      throw error;
    });
