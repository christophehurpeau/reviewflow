import { describe, expect, test } from "vitest";
import type { StoredCheckRun } from "../models/ChecksAndStatuses.ts";
import { getFailedOrWaitingChecksAndStatuses } from "./getFailedOrWaitingChecksAndStatuses.ts";

const getState = (
  conclusion: StoredCheckRun["conclusion"],
  checksAllowedToFail: string[] = [],
) =>
  getFailedOrWaitingChecksAndStatuses(
    {
      checksConclusionRecord: { a: { name: "ci/a", conclusion } },
      statusesConclusionRecord: {},
    },
    checksAllowedToFail,
  ).state;

describe("getFailedOrWaitingChecksAndStatuses", () => {
  test.each(["success", "neutral", "skipped"] as const)(
    "a check concluded %s passes",
    (conclusion) => {
      expect(getState(conclusion)).toBe("passed");
    },
  );

  test.each([
    "action_required",
    "cancelled",
    "failure",
    "stale",
    "startup_failure",
    "timed_out",
  ] as const)("a check concluded %s fails", (conclusion) => {
    expect(getState(conclusion as StoredCheckRun["conclusion"])).toBe("failed");
  });

  test("a check without conclusion is pending", () => {
    expect(getState(null)).toBe("pending");
  });

  test("a check allowed to fail does not", () => {
    expect(getState("action_required", ["ci/*"])).toBe("passed");
  });
});

describe("failedChecksAndStatuses", () => {
  test("carries the url of each failed check and status", () => {
    const { failedChecksAndStatuses } = getFailedOrWaitingChecksAndStatuses(
      {
        checksConclusionRecord: {
          a: {
            name: "build",
            conclusion: "failure",
            details_url: "https://ci.example/1",
          },
          b: {
            name: "build",
            conclusion: "failure",
            details_url: "https://ci.example/2",
          },
          c: { name: "lint", conclusion: "failure", details_url: null },
          d: { name: "test", conclusion: "failure" },
          e: {
            name: "passed",
            conclusion: "success",
            details_url: "https://ci.example/3",
          },
        },
        statusesConclusionRecord: {
          f: {
            context: "netlify",
            state: "error",
            target_url: "https://netlify.example/1",
          },
          g: { context: "codecov", state: "failure" },
        },
      },
      [],
    );

    expect(failedChecksAndStatuses).toEqual([
      { name: "build", url: "https://ci.example/1" },
      { name: "build", url: "https://ci.example/2" },
      { name: "lint", url: null },
      { name: "test", url: null },
      { name: "netlify", url: "https://netlify.example/1" },
      { name: "codecov", url: null },
    ]);
  });
});
