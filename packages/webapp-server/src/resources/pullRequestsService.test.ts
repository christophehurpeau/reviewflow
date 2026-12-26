import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MongoStores, Org } from "@reviewflow/core";
import type { PullRequestsService } from "@reviewflow/modules";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { createPullRequestsService } from "./pullRequestsService.ts";

const fetchMock = vi.fn<typeof fetch>();

const head = "a".repeat(40);
const base = "b".repeat(40);
const ref = { ownerRepo: "org/repo", number: 12 };

/** the membership cache is keyed on this object, so no two cases may share one */
const createUser = (): AuthenticatedWsUser => ({
  id: 42,
  login: "christophehurpeau",
  accessToken: "gh-token",
  sessionId: "session-id",
  signedInAt: Date.now(),
});

const repositories = [
  { _id: 7, account: { id: 1 }, fullName: "org/repo" },
  { _id: 8, account: { id: 42 }, fullName: "christophehurpeau/own" },
  { _id: 9, account: { id: 2 }, fullName: "other/secret" },
];

/** the user belongs to `org` (1), not to `other` (2) */
const createStores = (org: Partial<Org> = {}): MongoStores => {
  const orgs = [
    { _id: 1, login: "org", ...org },
    { _id: 2, login: "other" },
  ];
  const mongoStores: any = {
    orgMembers: {
      findAll: () =>
        Promise.resolve([{ org: { id: 1, login: "org" }, teams: [] }]),
      findOne: () => Promise.resolve(undefined),
    },
    orgs: {
      findAll: ({ _id }: { _id: { $in: number[] } }) =>
        Promise.resolve(orgs.filter((item) => _id.$in.includes(item._id))),
      findByKey: () => Promise.resolve(orgs[0]),
    },
    users: { findByKey: () => Promise.resolve(undefined) },
    accountOptions: { findAll: () => Promise.resolve([]) },
    prs: { findOne: () => Promise.resolve(undefined) },
    repositories: {
      findOne: (criteria: {
        "account.id": number;
        fullName: { $regex: string; $options: string };
      }) =>
        Promise.resolve(
          repositories.find(
            ({ account, fullName }) =>
              account.id === criteria["account.id"] &&
              new RegExp(
                criteria.fullName.$regex,
                criteria.fullName.$options,
              ).test(fullName),
          ),
        ),
    },
  };
  return mongoStores;
};

type Operations = {
  [Key in keyof PullRequestsService["operations"]]: (
    params: any,
    user?: AuthenticatedWsUser,
  ) => ReturnType<PullRequestsService["operations"][Key]>;
};

const createOperations = (org?: Partial<Org>): Operations =>
  createPullRequestsService({ mongoStores: createStores(org) }).operations;

describe("pullRequestsService", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response("diff --git a/a.ts b/a.ts\n")),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("reads a diff of an org's repository, whatever the case of its name", async () => {
    const diff = await createOperations().getDiff(
      { ownerRepo: "Org/Repo", number: 12, head, base },
      createUser(),
    );

    expect(diff.source).toBe("github");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("reads a repository of the user's own account", async () => {
    await createOperations().getDiff(
      { ownerRepo: "christophehurpeau/own", number: 1, head, base },
      createUser(),
    );

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([
    ["an account the user is not in", "other/secret", {}],
    ["a repository reviewflow does not know", "org/unknown", {}],
    ["a name used as a pattern", "org/r.po", {}],
    ["a suspended org", "org/repo", { status: "suspended" as const }],
  ])(
    "asks GitHub nothing for %s, with the same answer",
    async (name, ownerRepo, org) => {
      await expect(
        createOperations(org).getDiff(
          { ownerRepo, number: 12, head, base },
          createUser(),
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Reviewflow follows no such repository in your accounts",
      });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("requires a signed-in user", async () => {
    await expect(createOperations().getCandidates(ref)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it.each<[string, (operations: Operations) => Promise<unknown>]>([
    [
      "a repository path",
      (operations) =>
        operations.getCandidates(
          { ownerRepo: "org/repo/../x", number: 1 },
          createUser(),
        ),
    ],
    [
      "a number",
      (operations) =>
        operations.getCandidates(
          { ownerRepo: "org/repo", number: "1" },
          createUser(),
        ),
    ],
    [
      "a part",
      (operations) =>
        operations.getPart({ ...ref, part: "constructor" }, createUser()),
    ],
    [
      "a range",
      (operations) =>
        operations.getDiff({ ...ref, head: "main", base }, createUser()),
    ],
    [
      "a subject",
      (operations) =>
        operations.getRevisions({ ...ref, subjectId: {} }, createUser()),
    ],
    [
      "an edit",
      (operations) =>
        operations.edit({ ...ref, edit: { kind: "nuke" } }, createUser()),
    ],
  ])("refuses %s that is not one", async (name, call) => {
    await expect(call(createOperations())).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("writes with the user's token, on the repository that was checked", async () => {
    fetchMock.mockResolvedValue(new Response("{}"));

    const answer = await createOperations().edit(
      { ...ref, edit: { kind: "title", title: "feat: better" } },
      createUser(),
    );

    expect(answer).toEqual({ edited: "title", followUpError: null });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.github.com/repos/org/repo/pulls/12");
    expect(init).toMatchObject({
      method: "PATCH",
      headers: { authorization: "Bearer gh-token" },
    });
  });

  it("forwards GitHub's reason for a refused write", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { message: "Resource not accessible by integration" },
        { status: 403 },
      ),
    );

    await expect(
      createOperations().edit(
        { ...ref, edit: { kind: "title", title: "feat: better" } },
        createUser(),
      ),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining(
        "Resource not accessible by integration",
      ) as string,
    });
  });

  it("stops a client asking in a loop, for that user only", async () => {
    const operations = createOperations();
    const user = createUser();
    const read = (as: AuthenticatedWsUser) =>
      operations.getDiff({ ...ref, head, base }, as);

    for (let count = 0; count < 60; count++) await read(user);

    await expect(read(user)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    await expect(read({ ...createUser(), id: 43 })).resolves.toBeDefined();
  });

  it("answers null for a pull request reviewflow never handled", async () => {
    await expect(
      createOperations().getReviewflowPr(ref, createUser()),
    ).resolves.toEqual({ pr: null });
  });
});
