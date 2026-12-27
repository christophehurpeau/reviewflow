import { describe, expect, test } from "vitest";
import type { Org, OrgMember } from "@reviewflow/core";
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
      org,
    );
    expect(slack.mention(removedMember.user)).toBe("<@U4102>");

    storedMembers = [keptMember];
    await slack.pruneRemovedMembers();

    expect(slack.mention(removedMember.user)).toBe("removed");
    expect(slack.shouldShowLoginMessage(removedMember.user)).toBe(true);
    expect(slack.mention(keptMember.user)).toBe("<@U4101>");
  });

  test("follows a member through a rename, never the account that took their login", async () => {
    const renamedMember = createMember(4103, "old-login");
    const takerMember = createMember(4104, "taker");
    const relinkedMember: OrgMember = {
      ...renamedMember,
      user: { id: 4103, login: "new-login" },
      slack: { id: "U4103-relinked" },
    };
    const appContext = {
      mongoStores: {
        orgMembers: {
          findAll: () => Promise.resolve([renamedMember, takerMember]),
          findOne: () => Promise.resolve(relinkedMember),
        },
      },
    } as unknown as AppContext;
    nock("https://slack.com")
      .post("/api/conversations.open")
      .times(3)
      .reply(200, { ok: true, channel: { id: "D1" } });

    const slack = await initTeamSlack(
      appContext,
      { log: { error: () => {} } } as any,
      org,
    );
    await slack.updateSlackMember(4103);

    expect(slack.mention(relinkedMember.user)).toBe("<@U4103-relinked>");
    expect(slack.mention({ id: 4199, login: "old-login" })).toBe("old-login");
    expect(slack.mention(takerMember.user)).toBe("<@U4104>");
  });

  test.each(["already_reacted", "message_not_found"])(
    "ignores a reaction slack refuses with %s",
    async (slackError) => {
      const appContext = {
        mongoStores: {
          orgMembers: { findAll: () => Promise.resolve([keptMember]) },
        },
      } as unknown as AppContext;
      const slackApi = nock("https://slack.com")
        .post("/api/conversations.open")
        .reply(200, { ok: true, channel: { id: "D1" } })
        .post("/api/reactions.add")
        .reply(200, { ok: false, error: slackError });

      const slack = await initTeamSlack(
        appContext,
        { log: { debug: () => {}, error: () => {} } } as any,
        org,
      );

      await expect(
        slack.addReaction(keptMember.user, "ts-1", "D1", "speech_balloon"),
      ).resolves.toBeUndefined();
      expect(slackApi.isDone()).toBe(true);
    },
  );
});
