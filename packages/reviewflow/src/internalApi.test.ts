import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import type { Probot } from "probot";
import type { AppContext } from "./context/AppContext.ts";
import { getExistingAccountContext } from "./context/accountContext.ts";
import { syncOrg } from "./events/account-handlers/actions/syncOrg.ts";
import { syncTeamsAndTeamMembers } from "./events/account-handlers/actions/syncTeams.ts";
import { syncUser } from "./events/account-handlers/actions/syncUser.ts";
import { syncRepository } from "./events/repository-handlers/actions/syncRepository.ts";
import { deleteRepositoryData } from "./events/repository-handlers/utils/deleteRepositoryData.ts";
import { callApp } from "./tests/callRouter.ts";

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

// the test setup loads the app, which already evaluated resyncOrg with the real
// syncs: only a fresh copy of the router imports the mocks
vi.resetModules();
const { default: internalApiRouter } = await import("./internalApi.ts");

const secret = "internal-secret";
const authorized = { authorization: `Bearer ${secret}` };

const installationOctokit = {
  rest: { name: "rest" },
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
}: {
  org?: unknown;
  user?: unknown;
  repository?: unknown;
} = {}): Harness => {
  const auth = vi.fn(() => Promise.resolve(installationOctokit));

  const appContext = {
    mongoStores: {
      orgs: { findByKey: () => Promise.resolve(org) },
      users: { findByKey: () => Promise.resolve(user) },
      repositories: { findByKey: () => Promise.resolve(repository) },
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
    vi.mocked(getExistingAccountContext).mockReturnValue(
      Promise.resolve({ slack: { updateSlackMember } }) as any,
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
