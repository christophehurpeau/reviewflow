import { describe, expect, it, vi } from "vitest";
import type { UserRef } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import { readCountedApproverIds } from "./countedApprovals.ts";
import type { ReviewerWithState } from "./reviews.ts";

const buildContext = (permissions: Record<string, string>): any => ({
  octokit: {
    rest: {
      repos: {
        getCollaboratorPermissionLevel: vi.fn(
          ({ username }: { username: string }) => {
            const permission = permissions[username];
            if (!permission) {
              return Promise.reject(
                Object.assign(new Error("Not Found"), { status: 404 }),
              );
            }
            return Promise.resolve({ data: { permission } });
          },
        ),
      },
    },
  },
  repo: (params: Record<string, unknown>) => params,
});

const repoContext = (trustedApprovalApps: UserRef[] = []): any => ({
  config: {},
  options: { ...defaultAccountOptions, trustedApprovalApps },
});

const approver = (
  id: number,
  login: string,
  type: string,
  authorAssociation?: string,
): ReviewerWithState => ({
  id,
  login,
  type,
  authorAssociation,
  state: "APPROVED",
});

const readCounted = (
  context: any,
  approvers: ReviewerWithState[],
  trustedApprovalApps?: UserRef[],
): Promise<Set<number>> =>
  readCountedApproverIds({
    context,
    repoContext: repoContext(trustedApprovalApps),
    reviewsState: {
      reviewersWithState: approvers,
      requestedReviewers: [],
      requestedTeam: [],
    },
  });

describe("readCountedApproverIds", () => {
  it("counts users with write access", async () => {
    const context = buildContext({ owner: "admin", writer: "write" });

    await expect(
      readCounted(context, [
        approver(1, "owner", "User", "OWNER"),
        approver(2, "writer", "User", "COLLABORATOR"),
      ]),
    ).resolves.toEqual(new Set([1, 2]));
  });

  it("does not count a member or collaborator without write access", async () => {
    const context = buildContext({ reader: "read", unknown: "none" });

    await expect(
      readCounted(context, [
        approver(1, "reader", "User", "MEMBER"),
        approver(2, "unknown", "User", "COLLABORATOR"),
        approver(3, "deleted", "User", "MEMBER"),
      ]),
    ).resolves.toEqual(new Set());
  });

  it("does not request the permission of an outsider", async () => {
    const context = buildContext({ outsider: "write" });

    await expect(
      readCounted(context, [
        approver(1, "outsider", "User", "CONTRIBUTOR"),
        approver(2, "first-timer", "User", "NONE"),
      ]),
    ).resolves.toEqual(new Set());
    expect(
      context.octokit.rest.repos.getCollaboratorPermissionLevel,
    ).not.toHaveBeenCalled();
  });

  it("counts reviewflow and the trusted apps only", async () => {
    const context = buildContext({});

    await expect(
      readCounted(
        context,
        [
          approver(1, "reviewflow-dev[bot]", "Bot", "NONE"),
          approver(2, "renovate-approve[bot]", "Bot", "NONE"),
          approver(3, "other-app[bot]", "Bot", "MEMBER"),
        ],
        // matched by id: the login is display only
        [{ id: 2, login: "renamed[bot]" }],
      ),
    ).resolves.toEqual(new Set([1, 2]));
  });

  it("does not trust a user named like a trusted app", async () => {
    const context = buildContext({ "renovate-approve[bot]": "write" });

    await expect(
      readCounted(
        context,
        [approver(1, "renovate-approve[bot]", "User", "NONE")],
        // matched by id: the login is display only
        [{ id: 2, login: "renamed[bot]" }],
      ),
    ).resolves.toEqual(new Set());
  });

  it("fails rather than ignore an approval when github errors", async () => {
    const context = buildContext({});
    context.octokit.rest.repos.getCollaboratorPermissionLevel.mockRejectedValue(
      Object.assign(new Error("Server Error"), { status: 500 }),
    );

    await expect(
      readCounted(context, [approver(1, "member", "User", "MEMBER")]),
    ).rejects.toThrow("Server Error");
  });
});
