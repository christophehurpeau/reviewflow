import { describe, expect, test } from "vitest";
import type { Org, OrgMember } from "@reviewflow/core";
import { defaultConfig } from "@reviewflow/core";
import { nock } from "../../tests/setup.ts";
import type { AppContext } from "../AppContext.ts";
import { initTeamSlack } from "./initTeamSlack.ts";

const org: Org = {
  _id: 4001,
  created: new Date(0),
  updated: new Date(0),
  login: "org",
  slackToken: "xoxb-test",
  config: {},
  status: "active",
};

const createMember = (id: number, login: string): OrgMember => ({
  _id: `${org._id}_${id}`,
  created: new Date(0),
  updated: new Date(0),
  org: { id: org._id, login: org.login },
  user: { id, login },
  teams: [],
  slack: { id: `U${id}` },
});

const keptMember = createMember(4101, "kept");
const removedMember = createMember(4102, "removed");

describe("initTeamSlack", () => {
  test("stops messaging a member removed from the org", async () => {
    let storedMembers = [keptMember, removedMember];
    const appContext = {
      mongoStores: {
        orgMembers: { findAll: () => Promise.resolve(storedMembers) },
      },
    } as unknown as AppContext;
    nock("https://slack.com")
      .post("/api/conversations.open")
      .times(2)
      .reply(200, { ok: true, channel: { id: "D1" } });

    const slack = await initTeamSlack(
      appContext,
      { log: { error: () => {} } } as any,
      defaultConfig,
      org,
    );
    expect(slack.mention("removed")).toBe("<@U4102>");

    storedMembers = [keptMember];
    await slack.pruneRemovedMembers();

    expect(slack.mention("removed")).toBe("removed");
    expect(slack.shouldShowLoginMessage("removed")).toBe(true);
    expect(slack.mention("kept")).toBe("<@U4101>");
  });
});
