import { describe, expect, test } from "vitest";
import { isApproveOnLabel } from "./autoApproveLabel.ts";

const approveOnLabel = {
  labelNames: ["risk: low", "risk: none"],
  repositoryNames: ["aquastats"],
};

describe("isApproveOnLabel", () => {
  test("matches each configured label on a configured repository", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel,
        labelName: "risk: low",
        repositoryName: "aquastats",
      }),
    ).toBe(true);
    expect(
      isApproveOnLabel({
        approveOnLabel,
        labelName: "risk: none",
        repositoryName: "aquastats",
      }),
    ).toBe(true);
  });

  test("ignores the configured label on another repository", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel,
        labelName: "risk: low",
        repositoryName: "elax-dagster",
      }),
    ).toBe(false);
  });

  test("ignores another label", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel,
        labelName: "risk: high",
        repositoryName: "aquastats",
      }),
    ).toBe(false);
  });

  test("ignores every label when not configured", () => {
    expect(
      isApproveOnLabel({
        approveOnLabel: undefined,
        labelName: "risk: low",
        repositoryName: "aquastats",
      }),
    ).toBe(false);
  });
});
