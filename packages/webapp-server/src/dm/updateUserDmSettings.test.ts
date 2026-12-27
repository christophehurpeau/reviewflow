import { describe, expect, it, vi } from "vitest";
import type {
  MongoStores,
  OrgTeamEmbed,
  UserDmSettings,
} from "@reviewflow/core";
import { defaultDmSettings } from "@reviewflow/modules";
import { setDmSetting, setTeamSilenced } from "./updateUserDmSettings.ts";

const ref = { orgId: 1, userId: 42 };

const createExisting = (
  overrides: Partial<UserDmSettings> = {},
): UserDmSettings => ({
  _id: "1_42",
  orgId: 1,
  userId: 42,
  settings: { ...defaultDmSettings },
  silentTeams: [],
  created: new Date(),
  updated: new Date(),
  ...overrides,
});

const team: OrgTeamEmbed = { id: 9, name: "dev", slug: "dev" };

interface MockedStores {
  mongoStores: MongoStores;
  insertOne: ReturnType<typeof vi.fn>;
  partialUpdateOne: ReturnType<typeof vi.fn>;
}

const createStores = (existing: UserDmSettings | undefined): MockedStores => {
  const insertOne = vi.fn((object: Partial<UserDmSettings>) =>
    Promise.resolve({ ...object, created: new Date(), updated: new Date() }),
  );
  const partialUpdateOne = vi.fn(
    (object: UserDmSettings, update: Record<string, any>) =>
      Promise.resolve({ ...object, ...update.$set }),
  );

  const mongoStores: any = {
    userDmSettings: {
      findOne: () => Promise.resolve(existing),
      insertOne,
      partialUpdateOne,
    },
  };

  return { mongoStores, insertOne, partialUpdateOne };
};

describe("setDmSetting", () => {
  it("creates the document on the first change", async () => {
    const { mongoStores, insertOne } = createStores(undefined);

    await setDmSetting(mongoStores, {
      ...ref,
      target: "slack",
      key: "pr-review",
      value: false,
    });

    expect(insertOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: "1_42", orgId: 1, userId: 42 }),
    );
  });

  it("only changes the requested setting", async () => {
    const { mongoStores, partialUpdateOne } = createStores(createExisting());

    await setDmSetting(mongoStores, {
      ...ref,
      target: "slack",
      key: "pr-review",
      value: false,
    });

    expect(partialUpdateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: { settings: { ...defaultDmSettings, "pr-review": false } },
    });
  });

  it("keeps the other settings untouched", async () => {
    const { mongoStores, partialUpdateOne } = createStores(
      createExisting({
        settings: { ...defaultDmSettings, "pr-comment": false },
      }),
    );

    await setDmSetting(mongoStores, {
      ...ref,
      target: "slack",
      key: "pr-review",
      value: false,
    });

    expect(partialUpdateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: {
        settings: {
          ...defaultDmSettings,
          "pr-comment": false,
          "pr-review": false,
        },
      },
    });
  });
});

describe("setTeamSilenced", () => {
  it("adds the team when silencing it", async () => {
    const { mongoStores, partialUpdateOne } = createStores(createExisting());

    await setTeamSilenced(mongoStores, {
      ...ref,
      target: "slack",
      team,
      silenced: true,
    });

    expect(partialUpdateOne).toHaveBeenCalledWith(expect.anything(), {
      $addToSet: { silentTeams: team },
    });
  });

  it("writes nothing for a team silenced already, renamed or not", async () => {
    const { mongoStores, partialUpdateOne } = createStores(
      createExisting({ silentTeams: [{ ...team, name: "old name" }] }),
    );

    await setTeamSilenced(mongoStores, {
      ...ref,
      target: "slack",
      team,
      silenced: true,
    });

    expect(partialUpdateOne).not.toHaveBeenCalled();
  });

  it("pulls the team by id when unsilencing it", async () => {
    const { mongoStores, partialUpdateOne } = createStores(
      createExisting({ silentTeams: [team] }),
    );

    await setTeamSilenced(mongoStores, {
      ...ref,
      target: "slack",
      team,
      silenced: false,
    });

    expect(partialUpdateOne).toHaveBeenCalledWith(expect.anything(), {
      $pull: { silentTeams: { id: 9 } },
    });
  });
});

describe("the feed", () => {
  it("is set apart from slack", async () => {
    const { mongoStores, partialUpdateOne } = createStores(
      createExisting({ feedSettings: { "pr-comment": false } }),
    );

    await setDmSetting(mongoStores, {
      ...ref,
      target: "feed",
      key: "pr-review",
      value: false,
    });

    expect(partialUpdateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: { feedSettings: { "pr-comment": false, "pr-review": false } },
    });
  });

  it("silences and unsilences a team by id", async () => {
    const { mongoStores, partialUpdateOne } = createStores(createExisting());

    for (const silenced of [true, false]) {
      await setTeamSilenced(mongoStores, {
        ...ref,
        target: "feed",
        team,
        silenced,
      });
    }

    expect(partialUpdateOne).toHaveBeenNthCalledWith(1, expect.anything(), {
      $addToSet: { feedSilentTeamIds: 9 },
    });
    expect(partialUpdateOne).toHaveBeenNthCalledWith(2, expect.anything(), {
      $pull: { feedSilentTeamIds: 9 },
    });
  });
});
