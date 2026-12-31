import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import { backfillTeamPrivacy } from "./backfillTeamPrivacy.ts";

const updated = new Date("2026-11-01T08:00:00Z");

const listed = [
  { id: 1, privacy: "closed" },
  { id: 2, privacy: "secret" },
  { id: 3, privacy: "closed" },
];

describe("backfillTeamPrivacy", () => {
  let stores: TestMongoStores;
  const paginate = vi.fn();

  const auth = (installationId: number): Promise<any> =>
    Promise.resolve({
      paginate,
      rest: {
        teams: { list: "teams.list" },
        apps: {
          getInstallation: () =>
            Promise.resolve({
              data: {
                account:
                  installationId === 77
                    ? { id: 10, login: "renamed" }
                    : { id: 99, login: "other" },
              },
            }),
        },
      },
    });

  const insertOrg = (_id: number, fields: Record<string, unknown>) =>
    stores.db
      .collection("orgs")
      .insertOne({ _id: _id as any, login: `org-${String(_id)}`, ...fields });

  const insertTeam = (_id: number, orgId: number, privacy?: string) =>
    stores.db.collection("orgTeams").insertOne({
      _id: _id as any,
      org: { id: orgId, login: `org-${String(orgId)}` },
      name: `team ${String(_id)}`,
      updated,
      ...(privacy === undefined ? {} : { privacy }),
    });

  const readPrivacies = async (): Promise<unknown[]> => {
    const teams = await stores.db
      .collection("orgTeams")
      .find()
      .sort({ _id: 1 })
      .toArray();
    return teams.map(({ privacy }) => privacy);
  };

  beforeAll(async () => {
    stores = await createTestMongoStores({ mongod: true });
  });

  afterAll(async () => {
    await stores.dispose();
  });

  beforeEach(async () => {
    paginate.mockReset().mockResolvedValue(listed);
    await stores.db.collection("orgs").deleteMany({});
    await stores.db.collection("orgTeams").deleteMany({});
  });

  it("fills the teams without a privacy only, under the org's current login", async () => {
    await insertOrg(10, { installationId: 77 });
    await insertTeam(1, 10);
    await insertTeam(2, 10);
    await insertTeam(3, 10, "secret");
    await insertTeam(4, 10);

    expect(
      await backfillTeamPrivacy({ mongoStores: stores, auth, dryRun: false }),
    ).toEqual([{ fullName: "org-10", candidates: 3, updated: 2, skipped: 1 }]);
    expect(await readPrivacies()).toEqual([
      "closed",
      "secret",
      "secret",
      undefined,
    ]);
    expect(paginate).toHaveBeenCalledWith("teams.list", {
      org: "renamed",
      per_page: 100,
    });
    expect(
      await stores.db.collection("orgTeams").countDocuments({ updated }),
    ).toBe(4);
  });

  it("writes nothing in a dry run", async () => {
    await insertOrg(10, { installationId: 77 });
    await insertTeam(1, 10);

    expect(
      await backfillTeamPrivacy({ mongoStores: stores, auth, dryRun: true }),
    ).toEqual([{ fullName: "org-10", candidates: 1, updated: 1, skipped: 0 }]);
    expect(await readPrivacies()).toEqual([undefined]);
  });

  it("goes on after an org it cannot read", async () => {
    await insertOrg(10, { installationId: 77 });
    await insertOrg(11, { installationId: 78 });
    await insertOrg(12, { installationId: 79, status: "suspended" });
    await insertTeam(5, 11);
    await insertTeam(6, 12);
    await insertTeam(1, 10);

    const reports = await backfillTeamPrivacy({
      mongoStores: stores,
      auth,
      dryRun: false,
    });

    expect(reports.map(({ fullName, error }) => [fullName, error])).toEqual([
      ["org-10", undefined],
      ["org-11", "installation 78 does not belong to account 11"],
      ["org-12", "no active installation"],
    ]);
    expect(await readPrivacies()).toEqual(["closed", undefined, undefined]);
  });
});
