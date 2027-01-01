import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultAccountLabels,
  defaultAccountOptions,
} from "@reviewflow/modules";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import type { Probot } from "probot";
import { checkSyncRepositoryFile } from "./account-options/checkSyncRepositoryFile.ts";
import {
  enableRepositorySync,
  overwriteSyncRepository,
  removeRepositorySync,
  saveAccountOptions,
} from "./account-options/writeAccountOptions.ts";
import type { AppContext } from "./context/AppContext.ts";
import { getExistingAccountContext } from "./context/accountContext.ts";
import { syncAccountLogin } from "./context/syncAccountLogin.ts";
import { syncOrg } from "./events/account-handlers/actions/syncOrg.ts";
import { syncTeamsAndTeamMembers } from "./events/account-handlers/actions/syncTeams.ts";
import { syncUser } from "./events/account-handlers/actions/syncUser.ts";
import { syncRepository } from "./events/repository-handlers/actions/syncRepository.ts";
import { deleteRepositoryData } from "./events/repository-handlers/utils/deleteRepositoryData.ts";
import { callApp } from "./tests/callRouter.ts";

const labels = structuredClone(defaultAccountLabels);

vi.mock("./context/accountContext.ts", () => ({
  getExistingAccountContext: vi.fn(() => null),
}));
vi.mock("./events/account-handlers/actions/syncOrg.ts", () => ({
  syncOrg: vi.fn(() => Promise.resolve()),
}));
vi.mock("./events/account-handlers/actions/syncTeams.ts", () => ({
  syncTeamsAndTeamMembers: vi.fn(() => Promise.resolve()),
}));
vi.mock("./events/account-handlers/actions/syncUser.ts", () => ({
  syncUser: vi.fn(() => Promise.resolve()),
}));
vi.mock("./events/repository-handlers/utils/deleteRepositoryData.ts", () => ({
  deleteRepositoryData: vi.fn(() => Promise.resolve()),
}));
vi.mock("./events/repository-handlers/actions/syncRepository.ts", () => ({
  syncRepository: vi.fn(() => Promise.resolve("synced")),
}));
vi.mock("./context/syncAccountLogin.ts", () => ({
  syncAccountLogin: vi.fn(() => Promise.resolve()),
}));
vi.mock("./account-options/checkSyncRepositoryFile.ts", () => ({
  checkSyncRepositoryFile: vi.fn(() => Promise.resolve()),
}));
vi.mock("./account-options/writeAccountOptions.ts", () => ({
  saveAccountOptions: vi.fn(() => Promise.resolve()),
  enableRepositorySync: vi.fn(() => Promise.resolve()),
  removeRepositorySync: vi.fn(() => Promise.resolve()),
  overwriteSyncRepository: vi.fn(() => Promise.resolve()),
}));

// the test setup loads the app, which already evaluated resyncOrg with the real
// syncs: only a fresh copy of the router imports the mocks
vi.resetModules();
const { default: internalApiRouter } = await import("./internalApi.ts");
// the router's copy: a refusal is recognised by its class
const { AccountOptionsWriteRefusalError } =
  await import("./account-options/AccountOptionsWriteRefusalError.ts");

const secret = "internal-secret";
const authorized = { authorization: `Bearer ${secret}` };

const getInstallation = vi.fn();
const getPullRequest = vi.fn();
const removeRequestedReviewers = vi.fn();
const installationOctokit = {
  rest: {
    name: "rest",
    apps: { getInstallation },
    pulls: { get: getPullRequest, removeRequestedReviewers },
  },
  paginate: { name: "paginate" },
};

interface Harness {
  app: express.Express;
  auth: ReturnType<typeof vi.fn>;
}

const createApp = ({
  org,
  user,
  repository,
  pr,
}: {
  org?: unknown;
  user?: unknown;
  repository?: unknown;
  pr?: unknown;
} = {}): Harness => {
  const auth = vi.fn(() => Promise.resolve(installationOctokit));

  const appContext = {
    mongoStores: {
      orgs: { findByKey: () => Promise.resolve(org) },
      users: { findByKey: () => Promise.resolve(user) },
      repositories: { findByKey: () => Promise.resolve(repository) },
      prs: { findByKey: () => Promise.resolve(pr) },
    },
  } as unknown as AppContext;

  const app = express();
  app.use(
    "/api/internal",
    internalApiRouter({ auth } as unknown as Probot, appContext),
  );

  return { app, auth };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("INTERNAL_API_SECRET", secret);
  vi.mocked(getExistingAccountContext).mockReturnValue(null);
  getInstallation.mockImplementation(
    ({ installation_id: id }: { installation_id: number }) =>
      Promise.resolve({
        data: {
          account:
            id === 9
              ? { id: 42, login: "someone" }
              : { id: 1, login: "reviewflow" },
        },
      }),
  );
});

describe("secret", () => {
  it("refuses to build the router without the env variable", () => {
    vi.stubEnv("INTERNAL_API_SECRET", "");

    expect(() => createApp()).toThrow("Missing env variable");
  });

  it("rejects a request without an authorization header", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      body: { orgId: 1 },
    });

    expect(response.status).toBe(401);
  });

  it("rejects a wrong secret", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      headers: { authorization: "Bearer nope" },
      body: { orgId: 1 },
    });

    expect(response.status).toBe(401);
    expect(syncOrg).not.toHaveBeenCalled();
  });

  it("rejects a secret sharing the prefix but not the length", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      headers: { authorization: `Bearer ${secret}extra` },
      body: { orgId: 1 },
    });

    expect(response.status).toBe(401);
  });
});

describe("POST /sync/org", () => {
  it("rejects a missing orgId", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      headers: authorized,
      body: {},
    });

    expect(response.status).toBe(400);
  });

  it("answers not found for an unknown org", async () => {
    const { app } = createApp({ org: undefined });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      headers: authorized,
      body: { orgId: 1 },
    });

    expect(response.status).toBe(404);
    expect(syncOrg).not.toHaveBeenCalled();
  });

  it("syncs with the installation octokit, not the caller's", async () => {
    const { app, auth } = createApp({
      org: { _id: 1, login: "reviewflow", installationId: 77 },
    });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      headers: authorized,
      body: { orgId: 1 },
    });

    expect(response.status).toBe(204);
    expect(auth).toHaveBeenCalledWith(77);
    expect(syncOrg).toHaveBeenCalledWith(
      expect.anything(),
      installationOctokit.rest,
      installationOctokit.paginate,
      77,
      { id: 1, login: "reviewflow" },
    );
    expect(syncTeamsAndTeamMembers).toHaveBeenCalledWith(
      expect.anything(),
      installationOctokit.rest,
      installationOctokit.paginate,
      { id: 1, login: "reviewflow" },
    );
    expect(checkSyncRepositoryFile).toHaveBeenCalledWith({
      mongoStores: expect.anything(),
      octokit: installationOctokit,
      accountId: 1,
    });
  });

  it("syncs with the login GitHub has now, not the stored one", async () => {
    getInstallation.mockResolvedValue({
      data: { account: { id: 1, login: "renamed" } },
    });
    const { app } = createApp({
      org: { _id: 1, login: "reviewflow", installationId: 77 },
    });

    await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      headers: authorized,
      body: { orgId: 1 },
    });

    expect(syncAccountLogin).toHaveBeenCalledWith(expect.anything(), {
      type: "Organization",
      id: 1,
      login: "renamed",
    });
    expect(syncOrg).toHaveBeenCalledWith(
      expect.anything(),
      installationOctokit.rest,
      installationOctokit.paginate,
      77,
      { id: 1, login: "renamed" },
    );
  });

  it("refuses the installation of another account", async () => {
    getInstallation.mockResolvedValue({
      data: { account: { id: 2, login: "reviewflow" } },
    });
    const { app } = createApp({
      org: { _id: 1, login: "reviewflow", installationId: 77 },
    });

    // express answers the error with its html page
    await expect(
      callApp(app, {
        method: "POST",
        url: "/api/internal/sync/org",
        headers: authorized,
        body: { orgId: 1 },
      }),
    ).rejects.toThrow("not valid JSON");

    expect(syncOrg).not.toHaveBeenCalled();
  });

  it("refreshes the cached teams of the account context", async () => {
    const updateGithubTeamMembers = vi.fn(() => Promise.resolve());
    const pruneRemovedMembers = vi.fn(() => Promise.resolve());
    vi.mocked(getExistingAccountContext).mockReturnValue(
      Promise.resolve({
        updateGithubTeamMembers,
        slack: { pruneRemovedMembers },
      }) as any,
    );
    const { app } = createApp({
      org: { _id: 1, login: "reviewflow", installationId: 77 },
    });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      headers: authorized,
      body: { orgId: 1 },
    });

    expect(response.status).toBe(204);
    expect(updateGithubTeamMembers).toHaveBeenCalled();
    expect(pruneRemovedMembers).toHaveBeenCalled();
  });

  it("succeeds when the org has no cached account context", async () => {
    const { app } = createApp({
      org: { _id: 1, login: "reviewflow", installationId: 77 },
    });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/org",
      headers: authorized,
      body: { orgId: 1 },
    });

    expect(response.status).toBe(204);
    expect(syncOrg).toHaveBeenCalled();
  });
});

describe("POST /sync/user", () => {
  it("answers not found when reviewflow is not installed for the user", async () => {
    const { app } = createApp({ user: { _id: 42, login: "someone" } });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/user",
      headers: authorized,
      body: { userId: 42 },
    });

    expect(response.status).toBe(404);
    expect(syncUser).not.toHaveBeenCalled();
  });

  it("syncs the user with its own installation", async () => {
    const { app, auth } = createApp({
      user: { _id: 42, login: "someone", installationId: 9 },
    });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/user",
      headers: authorized,
      body: { userId: 42 },
    });

    expect(response.status).toBe(204);
    expect(auth).toHaveBeenCalledWith(9);
    expect(syncUser).toHaveBeenCalledWith(
      expect.anything(),
      installationOctokit.rest,
      9,
      {
        id: 42,
        login: "someone",
      },
    );
  });
});

describe("POST /sync/repository", () => {
  const orgRepository = {
    _id: 42,
    account: { id: 1, login: "reviewflow", type: "Organization" },
    fullName: "reviewflow/website",
  };

  it("rejects a missing repositoryId", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/repository",
      headers: authorized,
      body: {},
    });

    expect(response.status).toBe(400);
    expect(syncRepository).not.toHaveBeenCalled();
  });

  it("answers not found for an unknown repository", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/repository",
      headers: authorized,
      body: { repositoryId: 42 },
    });

    expect(response.status).toBe(404);
    expect(syncRepository).not.toHaveBeenCalled();
  });

  it("answers not found when the account has no installation", async () => {
    const { app } = createApp({
      repository: orgRepository,
      org: { _id: 1, login: "reviewflow" },
    });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/repository",
      headers: authorized,
      body: { repositoryId: 42 },
    });

    expect(response.status).toBe(404);
    expect(syncRepository).not.toHaveBeenCalled();
  });

  it("syncs a repository with the installation of its org", async () => {
    const { app, auth } = createApp({
      repository: orgRepository,
      org: { _id: 1, login: "reviewflow", installationId: 77 },
    });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/repository",
      headers: authorized,
      body: { repositoryId: 42 },
    });

    expect(response.status).toBe(204);
    expect(auth).toHaveBeenCalledWith(77);
    expect(syncRepository).toHaveBeenCalledWith({
      mongoStores: expect.anything(),
      octokit: installationOctokit,
      repository: orgRepository,
    });
  });

  it("syncs a repository of a user account with the user installation", async () => {
    const userRepository = {
      _id: 42,
      account: { id: 5, login: "someone", type: "User" },
      fullName: "someone/website",
    };
    const { app, auth } = createApp({
      repository: userRepository,
      user: { _id: 5, login: "someone", installationId: 9 },
    });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/sync/repository",
      headers: authorized,
      body: { repositoryId: 42 },
    });

    expect(response.status).toBe(204);
    expect(auth).toHaveBeenCalledWith(9);
    expect(syncRepository).toHaveBeenCalledWith(
      expect.objectContaining({ repository: userRepository }),
    );
  });
});

describe("POST /cleanup/repository", () => {
  it("rejects a missing repositoryId", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/cleanup/repository",
      headers: authorized,
      body: {},
    });

    expect(response.status).toBe(400);
    expect(deleteRepositoryData).not.toHaveBeenCalled();
  });

  it("deletes everything mirrored for the repository", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/cleanup/repository",
      headers: authorized,
      body: { repositoryId: 42 },
    });

    expect(response.status).toBe(204);
    expect(deleteRepositoryData).toHaveBeenCalledWith({
      mongoStores: expect.anything(),
      repositoryId: 42,
    });
  });
});

describe("POST /slack/org-installed", () => {
  it("rejects an incomplete body", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/slack/org-installed",
      headers: authorized,
      body: { orgId: 1 },
    });

    expect(response.status).toBe(400);
  });

  it("succeeds when no account context is cached yet", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/slack/org-installed",
      headers: authorized,
      body: { orgId: 1, orgLogin: "reviewflow" },
    });

    expect(response.status).toBe(204);
  });

  it("re-inits slack on the cached account context", async () => {
    const initSlack = vi.fn(() => Promise.resolve());
    vi.mocked(getExistingAccountContext).mockReturnValue(
      Promise.resolve({ initSlack }) as any,
    );
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/slack/org-installed",
      headers: authorized,
      body: { orgId: 1, orgLogin: "reviewflow" },
    });

    expect(response.status).toBe(204);
    expect(getExistingAccountContext).toHaveBeenCalledWith({
      type: "Organization",
      id: 1,
      login: "reviewflow",
    });
    expect(initSlack).toHaveBeenCalled();
  });
});

describe("POST /slack/member-linked", () => {
  it("updates the slack member on the cached account context", async () => {
    const updateSlackMember = vi.fn();
    const lock = vi.fn((callback: () => Promise<void>) => callback());
    vi.mocked(getExistingAccountContext).mockReturnValue(
      Promise.resolve({ lock, slack: { updateSlackMember } }) as any,
    );
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/slack/member-linked",
      headers: authorized,
      body: {
        orgId: 1,
        orgLogin: "reviewflow",
        userId: 42,
      },
    });

    expect(response.status).toBe(204);
    expect(lock).toHaveBeenCalledOnce();
    expect(updateSlackMember).toHaveBeenCalledWith(42);
  });

  it("rejects a body missing the user", async () => {
    const { app } = createApp();

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/slack/member-linked",
      headers: authorized,
      body: { orgId: 1, orgLogin: "reviewflow" },
    });

    expect(response.status).toBe(400);
  });
});

describe("POST /org/member-role", () => {
  const org = { _id: 1, login: "reviewflow", installationId: 77 };

  const callMemberRole = (app: express.Express, body: unknown) =>
    callApp(app, {
      method: "POST",
      url: "/api/internal/org/member-role",
      headers: authorized,
      body,
    });

  const withMembership = (
    auth: ReturnType<typeof vi.fn>,
    getMembershipForUser: () => Promise<unknown>,
  ): ReturnType<typeof vi.fn> => {
    const getMembership = vi.fn(getMembershipForUser);
    auth.mockResolvedValue({
      rest: { orgs: { getMembershipForUser: getMembership } },
    });
    return getMembership;
  };

  it.each([
    ["userLogin", { orgId: 1, userId: 7 }],
    ["userId", { orgId: 1, userLogin: "chris" }],
  ])("rejects a missing %s", async (field, body) => {
    const { app } = createApp({ org });

    const response = await callMemberRole(app, body);

    expect(response.status).toBe(400);
  });

  it("answers not found for an org without installation", async () => {
    const { app, auth } = createApp({ org: { _id: 1, login: "reviewflow" } });

    const response = await callMemberRole(app, {
      orgId: 1,
      userId: 7,
      userLogin: "chris",
    });

    expect(response.status).toBe(404);
    expect(auth).not.toHaveBeenCalled();
  });

  it("reads the role of an active owner with the installation octokit", async () => {
    const { app, auth } = createApp({ org });
    const getMembership = withMembership(auth, () =>
      Promise.resolve({
        data: { state: "active", role: "admin", user: { id: 7 } },
      }),
    );

    const response = await callMemberRole(app, {
      orgId: 1,
      userId: 7,
      userLogin: "chris",
    });

    expect(auth).toHaveBeenCalledWith(77);
    expect(getMembership).toHaveBeenCalledWith({
      org: "reviewflow",
      username: "chris",
    });
    expect(response).toEqual({ status: 200, body: { role: "admin" } });
  });

  it.each(["member", "billing_manager"])(
    "answers member for the %s role",
    async (role) => {
      const { app, auth } = createApp({ org });
      withMembership(auth, () =>
        Promise.resolve({ data: { state: "active", role, user: { id: 7 } } }),
      );

      const response = await callMemberRole(app, {
        orgId: 1,
        userId: 7,
        userLogin: "chris",
      });

      expect(response.body).toEqual({ role: "member" });
    },
  );

  it("answers no role for a pending invitation, even as owner", async () => {
    const { app, auth } = createApp({ org });
    withMembership(auth, () =>
      Promise.resolve({
        data: { state: "pending", role: "admin", user: { id: 7 } },
      }),
    );

    const response = await callMemberRole(app, {
      orgId: 1,
      userId: 7,
      userLogin: "chris",
    });

    expect(response.body).toEqual({ role: null });
  });

  it("answers no role when the login now belongs to another account", async () => {
    const { app, auth } = createApp({ org });
    withMembership(auth, () =>
      Promise.resolve({
        data: { state: "active", role: "admin", user: { id: 8 } },
      }),
    );

    const response = await callMemberRole(app, {
      orgId: 1,
      userId: 7,
      userLogin: "chris",
    });

    expect(response).toEqual({ status: 200, body: { role: null } });
  });

  it("answers no role when github does not know the membership", async () => {
    const { app, auth } = createApp({ org });
    withMembership(auth, () =>
      Promise.reject(Object.assign(new Error("Not Found"), { status: 404 })),
    );

    const response = await callMemberRole(app, {
      orgId: 1,
      userId: 7,
      userLogin: "chris",
    });

    expect(response).toEqual({ status: 200, body: { role: null } });
  });

  it("fails on any other github error", async () => {
    const { app, auth } = createApp({ org });
    withMembership(auth, () =>
      Promise.reject(Object.assign(new Error("Forbidden"), { status: 403 })),
    );
    // express's default handler answers html, which callApp cannot parse
    app.use(
      (error: Error, req: Request, res: Response, next: NextFunction): void => {
        res.status(500).json({ error: error.message });
      },
    );

    const response = await callMemberRole(app, {
      orgId: 1,
      userId: 7,
      userLogin: "chris",
    });

    expect(response).toEqual({ status: 500, body: { error: "Forbidden" } });
  });
});

describe("account options", () => {
  const org = { _id: 1, login: "reviewflow", installationId: 77 };
  const user = { _id: 5, login: "someone", installationId: 9 };
  const changedBy = { id: 7, login: "chris" };
  const storedChangedBy = {
    id: 7,
    login: "chris",
    at: expect.any(Date),
    via: "webapp",
  };

  const post = (app: express.Express, path: string, body: unknown) =>
    callApp(app, {
      method: "POST",
      url: `/api/internal/account/options${path}`,
      headers: authorized,
      body,
    });

  it("rejects a request without the secret", async () => {
    const { app } = createApp({ org });

    const response = await callApp(app, {
      method: "POST",
      url: "/api/internal/account/options",
      body: { accountId: 1, options: {}, changedBy },
    });

    expect(response.status).toBe(401);
    expect(saveAccountOptions).not.toHaveBeenCalled();
  });

  describe("POST /account/options", () => {
    it.each([
      ["accountId", { options: { labels }, changedBy }],
      ["changedBy", { accountId: 1, options: {} }],
      [
        "changedBy.login",
        { accountId: 1, options: { labels }, changedBy: { id: 7 } },
      ],
    ])("rejects a missing %s", async (_field, body) => {
      const { app } = createApp({ org });

      const response = await post(app, "", body);

      expect(response).toEqual({
        status: 400,
        body: { error: "Invalid accountId or changedBy" },
      });
      expect(saveAccountOptions).not.toHaveBeenCalled();
    });

    it("rejects invalid options with the reason", async () => {
      const { app } = createApp({ org });

      const response = await post(app, "", {
        accountId: 1,
        basedOn: 1000,
        options: { cleanTitle: "yes", labels },
        changedBy,
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: expect.stringMatching(/^Invalid options: `cleanTitle`/),
      });
      expect(saveAccountOptions).not.toHaveBeenCalled();
    });

    it.each([
      ["an unknown account", {}],
      ["an org without installation", { org: { _id: 1, login: "reviewflow" } }],
      ["a suspended org", { org: { ...org, status: "suspended" } }],
    ])("answers not found for %s", async (_case, accounts) => {
      const { app, auth } = createApp(accounts);

      const response = await post(app, "", {
        accountId: 1,
        basedOn: 1000,
        options: { labels },
        changedBy,
      });

      expect(response).toEqual({
        status: 404,
        body: { error: "Reviewflow is not installed for this account" },
      });
      expect(auth).not.toHaveBeenCalled();
      expect(saveAccountOptions).not.toHaveBeenCalled();
    });

    it("saves the options of an org with its installation octokit", async () => {
      const { app, auth } = createApp({ org });

      const response = await post(app, "", {
        accountId: 1,
        basedOn: 1000,
        options: { requiresReviewRequest: true, labels },
        changedBy,
      });

      expect(response.status).toBe(204);
      expect(auth).toHaveBeenCalledWith(77);
      expect(saveAccountOptions).toHaveBeenCalledWith({
        mongoStores: expect.anything(),
        octokit: installationOctokit,
        accountId: 1,
        accountType: "Organization",
        options: {
          ...defaultAccountOptions,
          requiresReviewRequest: true,
          labels,
        },
        basedOn: 1000,
        changedBy: storedChangedBy,
      });
    });

    it("refuses options without labels", async () => {
      const { app } = createApp({ org });

      const response = await post(app, "", {
        accountId: 1,
        basedOn: 1000,
        options: {},
        changedBy,
      });

      expect(response).toEqual({
        status: 400,
        body: { error: "Invalid options: `labels` is required" },
      });
    });

    it.each([undefined, "1000", 1.5])(
      "refuses the invalid basedOn %s",
      async (basedOn) => {
        const { app } = createApp({ org });

        const response = await post(app, "", {
          accountId: 1,
          basedOn,
          options: { labels },
          changedBy,
        });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: "Invalid basedOn" });
        expect(saveAccountOptions).not.toHaveBeenCalled();
      },
    );

    it("saves the options of a personal account", async () => {
      const { app, auth } = createApp({ user });

      const response = await post(app, "", {
        accountId: 5,
        basedOn: null,
        options: { labels },
        changedBy,
      });

      expect(response.status).toBe(204);
      expect(auth).toHaveBeenCalledWith(9);
      expect(saveAccountOptions).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: 5, accountType: "User" }),
      );
    });

    it("refuses an author id GitHub does not know, naming it", async () => {
      const { app, auth } = createApp({ org });
      const request = vi.fn(() =>
        Promise.reject(Object.assign(new Error("Not Found"), { status: 404 })),
      );
      auth.mockResolvedValueOnce({ request });

      const response = await post(app, "", {
        accountId: 1,
        basedOn: 1000,
        options: {
          autoApproveLabel: { authors: [{ id: 404, login: "renovate[bot]" }] },
          labels,
        },
        changedBy,
      });

      expect(request).toHaveBeenCalledWith("GET /user/{account_id}", {
        account_id: 404,
      });
      expect(response).toEqual({
        status: 400,
        body: { error: "No GitHub account has the id 404 (`renovate[bot]`)" },
      });
      expect(saveAccountOptions).not.toHaveBeenCalled();
    });

    it("answers a refused save with its status and reason", async () => {
      vi.mocked(saveAccountOptions).mockRejectedValueOnce(
        new AccountOptionsWriteRefusalError(
          409,
          "GitHub refused to commit reviewflow/settings: Repository rule violations found",
        ),
      );
      const { app } = createApp({ org });

      const response = await post(app, "", {
        accountId: 1,
        basedOn: 1000,
        options: { labels },
        changedBy,
      });

      expect(response).toEqual({
        status: 409,
        body: {
          error:
            "GitHub refused to commit reviewflow/settings: Repository rule violations found",
        },
      });
    });
  });

  describe("POST /account/options/repository-sync", () => {
    it("rejects a missing repositoryId", async () => {
      const { app } = createApp({ org });

      const response = await post(app, "/repository-sync", {
        accountId: 1,
        changedBy,
      });

      expect(response.status).toBe(400);
      expect(enableRepositorySync).not.toHaveBeenCalled();
      expect(removeRepositorySync).not.toHaveBeenCalled();
    });

    it("enables the sync with the installation octokit", async () => {
      const { app, auth } = createApp({ org });

      const response = await post(app, "/repository-sync", {
        accountId: 1,
        repositoryId: 42,
        changedBy,
      });

      expect(response.status).toBe(204);
      expect(auth).toHaveBeenCalledWith(77);
      expect(enableRepositorySync).toHaveBeenCalledWith({
        mongoStores: expect.anything(),
        octokit: installationOctokit,
        accountId: 1,
        accountType: "Organization",
        repositoryId: 42,
        changedBy: storedChangedBy,
      });
    });

    it("disables the sync for a null repositoryId", async () => {
      const { app, auth } = createApp({ org });

      const response = await post(app, "/repository-sync", {
        accountId: 1,
        repositoryId: null,
        changedBy,
      });

      expect(response.status).toBe(204);
      expect(removeRepositorySync).toHaveBeenCalledWith(expect.anything(), 1);
      expect(enableRepositorySync).not.toHaveBeenCalled();
      expect(auth).not.toHaveBeenCalled();
    });

    it("answers not found when the account has no installation", async () => {
      const { app } = createApp({ user: { _id: 5, login: "someone" } });

      const response = await post(app, "/repository-sync", {
        accountId: 5,
        repositoryId: 42,
        changedBy,
      });

      expect(response.status).toBe(404);
      expect(enableRepositorySync).not.toHaveBeenCalled();
    });
  });

  describe("POST /account/options/repository-sync/overwrite", () => {
    it("rejects a missing changedBy", async () => {
      const { app } = createApp({ org });

      const response = await post(app, "/repository-sync/overwrite", {
        accountId: 1,
      });

      expect(response.status).toBe(400);
      expect(overwriteSyncRepository).not.toHaveBeenCalled();
    });

    it("overwrites the repository with the installation octokit", async () => {
      const { app, auth } = createApp({ org });

      const response = await post(app, "/repository-sync/overwrite", {
        accountId: 1,
        changedBy,
      });

      expect(response.status).toBe(204);
      expect(auth).toHaveBeenCalledWith(77);
      expect(overwriteSyncRepository).toHaveBeenCalledWith({
        mongoStores: expect.anything(),
        octokit: installationOctokit,
        accountId: 1,
      });
    });

    it("answers a refusal with its status and reason", async () => {
      vi.mocked(overwriteSyncRepository).mockRejectedValueOnce(
        new AccountOptionsWriteRefusalError(
          409,
          "The options are not synced with a repository",
        ),
      );
      const { app } = createApp({ org });

      const response = await post(app, "/repository-sync/overwrite", {
        accountId: 1,
        changedBy,
      });

      expect(response).toEqual({
        status: 409,
        body: { error: "The options are not synced with a repository" },
      });
    });
  });
});

describe("POST /pull-request/remove-declined-review-request", () => {
  const org = { _id: 1, login: "reviewflow", installationId: 7 };
  const pr = {
    _id: "pr-id",
    account: { id: 1, login: "reviewflow", type: "Organization" },
    repo: { id: 6, name: "api" },
    pr: { number: 30 },
    reviews: { reviewRequested: [{ id: 42, login: "jane" }] },
    reviewDeclines: { 42: new Date() },
  };
  const target = { owner: "reviewflow", repo: "api", pull_number: 30 };

  const removeRequest = (harness: Harness, body: object) =>
    callApp(harness.app, {
      method: "POST",
      url: "/api/internal/pull-request/remove-declined-review-request",
      headers: authorized,
      body,
    });

  beforeEach(() => {
    getPullRequest.mockResolvedValue({
      data: {
        state: "open",
        requested_reviewers: [
          { id: 7, login: "jane" },
          { id: 42, login: "jane-renamed" },
        ],
      },
    });
    removeRequestedReviewers.mockResolvedValue({});
  });

  it("removes the request of the account with that id, whatever its login", async () => {
    const harness = createApp({ org, pr });

    const response = await removeRequest(harness, {
      prId: "pr-id",
      userId: 42,
    });

    expect(response.status).toBe(204);
    expect(harness.auth).toHaveBeenCalledWith(7);
    expect(removeRequestedReviewers).toHaveBeenCalledExactlyOnceWith({
      ...target,
      reviewers: ["jane-renamed"],
    });
  });

  it("succeeds when the request is gone already", async () => {
    getPullRequest.mockResolvedValue({
      data: { state: "open", requested_reviewers: [] },
    });

    const response = await removeRequest(createApp({ org, pr }), {
      prId: "pr-id",
      userId: 42,
    });

    expect(response.status).toBe(204);
    expect(removeRequestedReviewers).not.toHaveBeenCalled();
  });

  it.each([
    ["without a user", { org, pr }, { prId: "pr-id" }, 400],
    ["without a pull request", { org, pr }, { userId: 42 }, 400],
    ["of an unknown pull request", { org }, { prId: "pr-id", userId: 42 }, 404],
    [
      "without an installation",
      { org: { ...org, installationId: undefined }, pr },
      { prId: "pr-id", userId: 42 },
      404,
    ],
    [
      "of someone who posted no reason",
      { org, pr },
      { prId: "pr-id", userId: 7 },
      409,
    ],
  ])("refuses a removal %s", async (_name, stored, body, status) => {
    const response = await removeRequest(createApp(stored), body);

    expect(response.status).toBe(status);
    expect(removeRequestedReviewers).not.toHaveBeenCalled();
  });

  it("refuses a pull request closed on github", async () => {
    getPullRequest.mockResolvedValue({
      data: { state: "closed", requested_reviewers: [{ id: 42 }] },
    });

    const response = await removeRequest(createApp({ org, pr }), {
      prId: "pr-id",
      userId: 42,
    });

    expect(response.status).toBe(409);
    expect(removeRequestedReviewers).not.toHaveBeenCalled();
  });
});
