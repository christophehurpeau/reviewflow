import { describe, expect, it } from "vitest";
import { externalPullRequestUrl } from "./externalPullRequestUrl.ts";

const pr = { orgLogin: "reviewflow", repoName: "api.js", number: 12 };

describe("externalPullRequestUrl", () => {
  it("addresses the pull request on GitHub", () => {
    expect(externalPullRequestUrl("github", pr, "review")).toBe(
      "https://github.com/reviewflow/api.js/pull/12",
    );
  });

  it("addresses the pull request in the local app", () => {
    expect(externalPullRequestUrl("app", pr)).toBe(
      "http://127.0.0.1:7450/pull-request?repo=reviewflow%2Fapi.js&number=12",
    );
  });

  it("opens the local app on the review", () => {
    expect(externalPullRequestUrl("app", pr, "review")).toBe(
      "http://127.0.0.1:7450/pull-request?repo=reviewflow%2Fapi.js&number=12&tab=review",
    );
  });
});
