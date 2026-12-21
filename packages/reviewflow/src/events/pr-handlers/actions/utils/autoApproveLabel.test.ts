import { describe, expect, test } from "vitest";
import {
  getSlackChannelsOnMerge,
  isApproveOnLabel,
} from "./autoApproveLabel.ts";

const rule = {
  labelNames: ["risk: low", "risk: none"],
  repositories: [{ id: 1, name: "aquastats" }],
};
const approveOnLabel = [rule];

describe("isApproveOnLabel", () => {
  test("matches each configured label on a configured repository", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel,
        labelName: "risk: low",
        repositoryId: 1,
      }),
    ).toBe(true);
    expect(
      isApproveOnLabel({
        approveOnLabel,
        labelName: "risk: none",
        repositoryId: 1,
      }),
    ).toBe(true);
  });

  test("ignores the configured label on another repository", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel,
        labelName: "risk: low",
        repositoryId: 2,
      }),
    ).toBe(false);
  });

  test("matches a configured repository by id, whatever its name now", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel: [
          { ...rule, repositories: [{ id: 1, name: "renamed-since" }] },
        ],
        labelName: "risk: low",
        repositoryId: 1,
      }),
    ).toBe(true);
  });

  test("matches the label of any rule of the repository", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel: [
          { labelNames: ["risk: high"], repositories: [{ id: 2, name: "x" }] },
          {
            labelNames: ["risk: medium"],
            repositories: [{ id: 1, name: "y" }],
          },
        ],
        labelName: "risk: medium",
        repositoryId: 1,
      }),
    ).toBe(true);
  });

  test("ignores another label", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel,
        labelName: "risk: high",
        repositoryId: 1,
      }),
    ).toBe(false);
  });

  test("ignores every label when not configured", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel: undefined,
        labelName: "risk: low",
        repositoryId: 1,
      }),
    ).toBe(false);
  });
});

describe("getSlackChannelsOnMerge", () => {
  const hotfix = {
    labelNames: [":rotating_light: hotfix"],
    repositories: [{ id: 1, name: "aquastats" }],
    slackChannelOnMerge: "C0123ABCD",
  };

  test("gives the channel of a rule carrying a label of the pull request", () => {
    expect(
      getSlackChannelsOnMerge([rule, hotfix], 1, [
        ":rotating_light: hotfix",
        "bug",
      ]),
    ).toEqual([
      { channel: "C0123ABCD", labelNames: [":rotating_light: hotfix"] },
    ]);
  });

  test("gives a channel once, with the labels matched by its rules", () => {
    expect(
      getSlackChannelsOnMerge(
        [
          hotfix,
          { ...hotfix, labelNames: ["urgent", ":rotating_light: hotfix"] },
          { ...hotfix, labelNames: ["other"] },
        ],
        1,
        ["urgent", ":rotating_light: hotfix"],
      ),
    ).toEqual([
      {
        channel: "C0123ABCD",
        labelNames: [":rotating_light: hotfix", "urgent"],
      },
    ]);
  });

  test("gives each channel", () => {
    expect(
      getSlackChannelsOnMerge(
        [
          hotfix,
          { ...hotfix, labelNames: ["urgent"], slackChannelOnMerge: "G9" },
        ],
        1,
        ["urgent", ":rotating_light: hotfix"],
      ),
    ).toEqual([
      { channel: "C0123ABCD", labelNames: [":rotating_light: hotfix"] },
      { channel: "G9", labelNames: ["urgent"] },
    ]);
  });

  test("ignores a rule without channel, without the label, or of another repository", () => {
    expect(getSlackChannelsOnMerge([rule], 1, ["risk: low"])).toEqual([]);
    expect(getSlackChannelsOnMerge([hotfix], 1, ["bug"])).toEqual([]);
    expect(
      getSlackChannelsOnMerge([hotfix], 2, [":rotating_light: hotfix"]),
    ).toEqual([]);
    expect(
      getSlackChannelsOnMerge(undefined, 1, [":rotating_light: hotfix"]),
    ).toEqual([]);
  });
});
