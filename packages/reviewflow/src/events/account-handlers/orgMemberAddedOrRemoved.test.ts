import { beforeEach, describe, expect, test, vi } from "vitest";
import type { OrgMember } from "@reviewflow/core";
import type { Probot } from "probot";
import { getExistingAccountContext } from "../../context/accountContext.ts";
import {
  initializeProbotApp,
  mockAccessToken,
  nock,
} from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

nock.disableNetConnect();

// an account whose config maps a GitHub team to a config team
const organization = { id: 82_395_650, login: "Elax-Energie" };
const dev = { id: 10, login: "dev" };

const devMember: OrgMember = {
  _id: `${organization.id}_${dev.id}`,
  created: new Date(0),
  updated: new Date(0),
  org: organization,
  user: dev,
  teams: [{ id: 1, name: "devs", slug: "devs" }],
};

const memberRemovedPayload = {
  action: "member_removed",
  organization,
  membership: { user: { ...dev, type: "User" } },
  installation: { id: 1 },
  sender: { id: 1, login: "admin", type: "User" },
} as unknown as ProbotEvent<"organization.member_removed">["payload"];

describe("organization member removed", (): void => {
  let probot: Probot;
  let storedMembers: OrgMember[];

  beforeEach(async () => {
    vi.clearAllMocks();
    storedMembers = [devMember];
    probot = await initializeProbotApp({
      orgs: {
        findByKey: () =>
          Promise.resolve({
            _id: organization.id,
            ...organization,
            installationId: 1,
          }),
        findOne: () => Promise.resolve(undefined),
        upsertOne: () => Promise.resolve({ _id: organization.id }),
      },
      orgMembers: {
        findAll: () => Promise.resolve(storedMembers),
        deleteMany: vi.fn(() => {
          storedMembers = [];
          return Promise.resolve();
        }),
      },
    });
  });

  test("drops the teams of the removed member from the account context", async (): Promise<void> => {
    mockAccessToken();
    nock("https://api.github.com")
      .get(`/orgs/${organization.login}/members`)
      .query(true)
      .reply(200, []);

    await probot.receive({
      id: "1",
      name: "organization",
      payload: memberRemovedPayload,
    });

    const accountContext = await getExistingAccountContext({
      ...organization,
      type: "Organization",
    });
    expect(accountContext?.getGithubTeamIdsForUser(dev.id)).toEqual([]);
  });
});
