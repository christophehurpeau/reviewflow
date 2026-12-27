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
