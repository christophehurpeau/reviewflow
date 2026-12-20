import { describe, expect, test } from "vitest";
import { isApproveOnLabel } from "./autoApproveLabel.ts";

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
