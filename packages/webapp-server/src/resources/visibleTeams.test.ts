import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrgMember } from "@reviewflow/core";
import { callBotApiForJson } from "../botApi.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { canSeeTeam } from "./visibleTeams.ts";

vi.mock("../botApi.ts", () => ({
  callBotApi: vi.fn(),
  callBotApiForJson: vi.fn(),
}));

const membership = {
  user: { id: 42, login: "jane-doe" } as unknown as AuthenticatedWsUser,
  orgMember: {
    org: { id: 1, login: "reviewflow" },
    teams: [{ id: 5, name: "core", slug: "core" }],
  } as unknown as OrgMember,
};

describe("canSeeTeam", () => {
  beforeEach(() => {
    vi.mocked(callBotApiForJson).mockReset();
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "member" });
  });

  it.each([
    ["shows a visible team", { _id: 9, privacy: "closed" }, true],
    ["shows a secret team to its member", { _id: 5, privacy: "secret" }, true],
    ["hides a secret team", { _id: 9, privacy: "secret" }, false],
    ["hides a team whose privacy is unknown", { _id: 9 }, false],
  ])("%s", async (_, team, expected) => {
    expect(await canSeeTeam(team, membership)).toBe(expected);
  });

  it("shows a secret team to an owner", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "admin" });

    expect(await canSeeTeam({ _id: 9, privacy: "secret" }, membership)).toBe(
      true,
    );
  });
});
