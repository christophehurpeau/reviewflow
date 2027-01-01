import { describe, expect, it, vi } from "vitest";
import type { MongoStores, User } from "@reviewflow/core";
import type { MergeBy, OpenPullRequestsIn } from "@reviewflow/modules";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { createUsersService } from "./usersService.ts";

vi.mock("../botApi.ts", () => ({ callBotApi: vi.fn() }));

const loggedInUser: AuthenticatedWsUser = {
  id: 42,
  login: "christophehurpeau",
  accessToken: "gh-token",
  sessionId: "session-id",
  signedInAt: Date.now(),
};

const knownUser = { _id: 42, login: "christophehurpeau", type: "User" };

/** `null`: reviewflow has no document for the user */
const createStores = (userInDb: Partial<User> | null = knownUser) => {
  const partialUpdateByKey = vi.fn(() =>
    Promise.resolve(userInDb ?? undefined),
  );
  const createQuerySingleItem = vi.fn(() => "query");
  const mongoStores = {
    users: { partialUpdateByKey, createQuerySingleItem },
  } as unknown as MongoStores;
  return { mongoStores, partialUpdateByKey, createQuerySingleItem };
};

const createService = (mongoStores: MongoStores) =>
  createUsersService({ mongoStores }, new Set());

describe("setMergeBy", () => {
  it.each(["reviewflow", "self"] as const)(
    "sets %s on the logged-in user's own document",
    async (mergeBy) => {
      const { mongoStores, partialUpdateByKey } = createStores();

      await createService(mongoStores).operations.setMergeBy(
        { mergeBy },
        loggedInUser,
      );

      expect(partialUpdateByKey).toHaveBeenCalledWith(
        42,
        { $set: { mergeBy } },
        undefined,
        { allowNotFound: true },
      );
    },
  );

  it("unsets the setting with null, back to not chosen", async () => {
    const { mongoStores, partialUpdateByKey } = createStores();

    await createService(mongoStores).operations.setMergeBy(
      { mergeBy: null },
      loggedInUser,
    );

    expect(partialUpdateByKey).toHaveBeenCalledWith(
      42,
      { $unset: { mergeBy: true } },
      undefined,
      { allowNotFound: true },
    );
  });

  it("refuses a value outside the setting", async () => {
    const { mongoStores, partialUpdateByKey } = createStores();

    await expect(
      createService(mongoStores).operations.setMergeBy(
        { mergeBy: "bot" as MergeBy },
        loggedInUser,
      ),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(partialUpdateByKey).not.toHaveBeenCalled();
  });

  it("refuses an unauthenticated connection", async () => {
    const { mongoStores, partialUpdateByKey } = createStores();

    await expect(
      createService(mongoStores).operations.setMergeBy(
        { mergeBy: "self" },
        undefined,
      ),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(partialUpdateByKey).not.toHaveBeenCalled();
  });

  it("reports a user reviewflow has no document for", async () => {
    const { mongoStores } = createStores(null);

    await expect(
      createService(mongoStores).operations.setMergeBy(
        { mergeBy: "self" },
        loggedInUser,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("setOpenPullRequestsIn", () => {
  it.each(["webapp", "github", "app"] as const)(
    "sets %s on the logged-in user's own document",
    async (openPullRequestsIn) => {
      const { mongoStores, partialUpdateByKey } = createStores();

      await createService(mongoStores).operations.setOpenPullRequestsIn(
        { openPullRequestsIn },
        loggedInUser,
      );

      expect(partialUpdateByKey).toHaveBeenCalledWith(
        42,
        { $set: { openPullRequestsIn } },
        undefined,
        { allowNotFound: true },
      );
    },
  );

  it("refuses a value outside the setting", async () => {
    const { mongoStores, partialUpdateByKey } = createStores();

    await expect(
      createService(mongoStores).operations.setOpenPullRequestsIn(
        { openPullRequestsIn: "https://evil.test" as OpenPullRequestsIn },
        loggedInUser,
      ),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(partialUpdateByKey).not.toHaveBeenCalled();
  });

  it("refuses an unauthenticated connection", async () => {
    const { mongoStores, partialUpdateByKey } = createStores();

    await expect(
      createService(mongoStores).operations.setOpenPullRequestsIn(
        { openPullRequestsIn: "app" },
        undefined,
      ),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(partialUpdateByKey).not.toHaveBeenCalled();
  });
});

describe("queryMe", () => {
  const transformMe = async (account: Partial<User>) => {
    const { mongoStores, createQuerySingleItem } = createStores();
    await createService(mongoStores).queries.queryMe({}, loggedInUser);
    const [{ criteria, transformer }] = createQuerySingleItem.mock
      .calls[0] as unknown as [
      { criteria: unknown; transformer: (account: User) => unknown },
    ];
    return { criteria, summary: transformer(account as User) };
  };

  it("reads the logged-in user's own document, with their settings", async () => {
    expect(
      await transformMe({
        ...knownUser,
        mergeBy: "self",
        openPullRequestsIn: "github",
      }),
    ).toEqual({
      criteria: { _id: 42 },
      summary: {
        _id: 42,
        login: "christophehurpeau",
        installed: false,
        paidEnabled: false,
        mergeBy: "self",
        openPullRequestsIn: "github",
      },
    });
  });

  it("gives the installation on the personal account", async () => {
    const { summary } = await transformMe({
      ...knownUser,
      installationId: 621_300,
    });
    expect(summary).toMatchObject({ installed: true, installationId: 621_300 });
  });

  it("leaves the setting absent when not chosen", async () => {
    const { summary } = await transformMe(knownUser);
    expect(summary).toMatchObject({ mergeBy: undefined });
  });
});
