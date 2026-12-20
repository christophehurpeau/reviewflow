import { describe, expect, test } from "vitest";
import { matchesAnyNamePattern, matchesNamePattern } from "./namePattern.ts";

describe("matchesNamePattern", () => {
  test.each([
    ["infra-*", "infra-api", true],
    ["infra-*", "infra-", true],
    ["infra-*", "old-infra-api", false],
    ["*-configs*", "shared-configs", true],
    ["*orb*", "circleci-orbs", true],
    ["devenv", "DevEnv", true],
    ["devenv", "devenv-2", false],
    ["codecov/*", "codecov/patch", true],
    ["ci/circleci: test-e2e", "ci/circleci: test-e2e", true],
    ["a.b", "axb", false],
    ["(a)", "(a)", true],
  ])("%s matches %s: %s", (pattern, name, expected) => {
    expect(matchesNamePattern(pattern, name)).toBe(expected);
  });

  test("any pattern of a list matches", () => {
    expect(matchesAnyNamePattern(["a", "b*"], "bc")).toBe(true);
    expect(matchesAnyNamePattern([], "bc")).toBe(false);
  });
});
