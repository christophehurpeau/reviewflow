import { describe, expect, it, vi } from "vitest";
import type {
  MongoStores,
  PersonalToken,
  ReviewflowPr,
} from "@reviewflow/core";
import type { MergeBy } from "@reviewflow/modules";
import express from "express";
import { hashPersonalToken } from "../auth/personalTokens.ts";
import { callApp } from "../tests/callRouter.ts";
import { liveRelayState } from "../tests/relayState.ts";
import apiRouter from "./apiRouter.ts";

const plainToken = "rfp_valid-token";

/** accounts are cached per token id: every case uses a token of its own */
const createToken = (_id: string): PersonalToken => ({
  _id,
  userId: 42,
  userLogin: "christophehurpeau",
  name: "vigie on MacBook",
  hash: hashPersonalToken(plainToken),
  prefix: "rfp_vali",
  created: new Date("2026-10-01T09:00:00Z"),
  updated: new Date("2026-10-01T09:00:00Z"),
});

const pr = {
  _id: "pr-id",
  account: { id: 1, login: "octo-org", type: "Organization" },
  repo: { id: 20, name: "api" },
  pr: { number: 412 },
  baseRef: "main",
  commentId: 1,
  title: "feat: add the read api",
  isDraft: false,
  isClosed: false,
  reviews: {
    approved: [],
    changesRequested: [],
    commented: [],
    dismissed: [],
    reviewRequested: [{ id: 42, login: "christophehurpeau" }],
    teamReviewRequested: [],
    reviewed: [],
  },
  assignees: [],
  created: new Date("2026-10-01T09:00:00Z"),
  updated: new Date("2026-10-02T10:00:00Z"),
} as unknown as ReviewflowPr;

interface CreateAppOptions {
  storedPr?: ReviewflowPr;
  mergeBy?: MergeBy;
  memberMergeBy?: MergeBy;
  orgMergeBy?: MergeBy;
}

/** member of org 1 (allows tokens) and org 2 (does not); repo 20 is octo-org/api */
const createApp = (
  tokenId: string,
  { storedPr = pr, mergeBy, memberMergeBy, orgMergeBy }: CreateAppOptions = {},
) => {
  const repositoriesFindOne = vi.fn((criteria: Record<string, unknown>) => {
    const { "account.id": accountId, fullName } = criteria as {
      "account.id": number;
      fullName: { $regex: string; $options: string };
    };
    const matches =
      accountId === 1 &&
      new RegExp(fullName.$regex, fullName.$options).test("octo-org/api");
    return Promise.resolve(
      matches
        ? {
            _id: 20,
            fullName: "octo-org/api",
            settings: {
              defaultBranch: "main",
              defaultBranchProtectionRules: {
                requiresConversationResolution: true,
              },
            },
          }
        : null,
    );
  });
  const prsFindOne = vi.fn((criteria: Record<string, unknown>) =>
    Promise.resolve(
      criteria["account.id"] === 1 &&
        criteria["repo.id"] === 20 &&
        criteria["pr.number"] === 412
        ? storedPr
        : null,
    ),
  );

  const mongoStores = {
    accountOptions: { findAll: () => Promise.resolve([]) },
    personalTokens: {
      findOne: () => Promise.resolve(createToken(tokenId)),
      partialUpdateByKey: () => Promise.resolve(),
    },
    orgMembers: {
      findAll: () =>
        Promise.resolve([
          { org: { id: 1, login: "octo-org" }, teams: [] },
          { org: { id: 2, login: "reviewflow" }, teams: [] },
        ]),
      findOne: () =>
        Promise.resolve({
          org: { id: 1, login: "octo-org" },
          teams: [],
          mergeBy: memberMergeBy,
        }),
    },
    users: {
      findByKey: () =>
        Promise.resolve({ _id: 42, paidFeatures: { enabled: true }, mergeBy }),
    },
    orgs: {
      findAll: () =>
        Promise.resolve([
          {
            _id: 1,
            login: "octo-org",
            config: { allowPersonalTokens: true },
            paidFeatures: { enabled: true },
          },
          { _id: 2, login: "reviewflow", config: {} },
        ]),
      findByKey: () =>
        Promise.resolve({
          _id: 1,
          login: "octo-org",
          config: { mergeBy: orgMergeBy },
        }),
    },
    repositories: { findOne: repositoriesFindOne },
    prs: { findOne: prsFindOne },
  } as unknown as MongoStores;

  const app = express();
  app.use(
    "/api",
    apiRouter({ mongoStores }, { getRelayState: liveRelayState }),
  );

  return { app, repositoriesFindOne, prsFindOne };
};

const getPr = (app: express.Express, path: string) =>
  callApp(app, {
    method: "GET",
    url: `/api/pr/v1/${path}`,
    headers: { authorization: `Bearer ${plainToken}` },
  });

describe("GET /api/pr/v1/:owner/:repo/:number", () => {
  it("returns the pull request detail for the reader", async () => {
    const { app, prsFindOne } = createApp("t-pr-ok");

    const response = await getPr(app, "octo-org/api/412");

    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      _id: "pr-id",
      ownerRepo: "octo-org/api",
      number: 412,
      state: "open",
      myBuckets: ["requested-reviews"],
      updatedAt: "2026-10-02T10:00:00.000Z",
      conversationResolutionRequired: true,
      automergeLabel: null,
      skipCiLabel: null,
      approvalReleasesAutoMerge: true,
      autoMergeCommitMessage: null,
      mergeBy: null,
    });
    expect(prsFindOne).toHaveBeenCalledWith({
      "account.id": 1,
      "repo.id": 20,
      "pr.number": 412,
    });
  });

  it("returns the commit message reviewflow expects and the reader's merge-by setting", async () => {
    const { app } = createApp("t-pr-merge-by", {
      storedPr: {
        ...pr,
        autoMergeCommitMessage: {
          title: "feat: add the read api (#412)",
          body: "Closes #400",
        },
      },
      mergeBy: "self",
    });

    const response = await getPr(app, "octo-org/api/412");

    expect(JSON.parse(response.body)).toMatchObject({
      autoMergeCommitMessage: {
        title: "feat: add the read api (#412)",
        body: "Closes #400",
      },
      mergeBy: "self",
    });
  });

  it("answers the setting that applies to the reader in the org", async () => {
    const withOrgDefault = createApp("t-pr-org-merge-by", {
      orgMergeBy: "self",
    });
    const withMemberChoice = createApp("t-pr-member-merge-by", {
      mergeBy: "self",
      memberMergeBy: "reviewflow",
      orgMergeBy: "self",
    });

    const [orgDefault, memberChoice] = await Promise.all([
      getPr(withOrgDefault.app, "octo-org/api/412"),
      getPr(withMemberChoice.app, "octo-org/api/412"),
    ]);

    expect(JSON.parse(orgDefault.body)).toMatchObject({ mergeBy: "self" });
    expect(JSON.parse(memberChoice.body)).toMatchObject({
      mergeBy: "reviewflow",
    });
  });

  it("matches the owner and the repository case-insensitively", async () => {
    const { app } = createApp("t-pr-case");

    const response = await getPr(app, "OCTO-ORG/Api/412");

    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      ownerRepo: "octo-org/api",
    });
  });

  it("answers 404 for an unknown pull request, repository or number", async () => {
    const { app } = createApp("t-pr-404");

    for (const path of [
      "octo-org/api/999",
      "octo-org/nope/412",
      "octo-org/api/0",
      "octo-org/api/abc",
      "octo-org/api/1e3",
    ]) {
      const response = await getPr(app, path);
      expect(response.status, path).toBe(404);
      expect(JSON.parse(response.body)).toEqual({
        error: { code: "notFound", message: "Pull request not found" },
      });
    }
  });

  it("answers 403 for an organization that does not allow tokens, without looking any data up", async () => {
    const { app, repositoriesFindOne, prsFindOne } = createApp("t-pr-403");

    const response = await getPr(app, "reviewflow/api/412");

    expect(response.status).toBe(403);
    expect(JSON.parse(response.body)).toEqual({
      error: {
        code: "forbidden",
        message: "The token cannot read this account",
      },
    });
    expect(repositoriesFindOne).not.toHaveBeenCalled();
    expect(prsFindOne).not.toHaveBeenCalled();
  });

  it("answers the same 403 for an owner nobody knows, and for a pull request that does not exist", async () => {
    const { app } = createApp("t-pr-403-same");

    const unknown = await getPr(app, "stranger/api/412");
    const missing = await getPr(app, "reviewflow/nope/1");

    expect(unknown.status).toBe(403);
    expect(missing.status).toBe(403);
    expect(unknown.body).toBe(missing.body);
  });

  it("requires a token", async () => {
    const { app } = createApp("t-pr-401");

    const response = await callApp(app, {
      method: "GET",
      url: "/api/pr/v1/octo-org/api/412",
    });

    expect(response.status).toBe(401);
  });
});
