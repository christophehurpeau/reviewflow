import { describe, expect, it } from "vitest";
import { conversationResolutionRequired } from "./conversationResolution.ts";

describe("conversationResolutionRequired", () => {
  it("is the default branch's rule for a pull request into it", () => {
    expect(
      conversationResolutionRequired(
        {
          defaultBranch: "main",
          defaultBranchProtectionRules: {
            requiresConversationResolution: true,
          },
        },
        "main",
      ),
    ).toBe(true);
    expect(
      conversationResolutionRequired(
        {
          defaultBranch: "main",
          defaultBranchProtectionRules: { requiresStatusChecks: true },
        },
        "main",
      ),
    ).toBe(false);
  });

  it("is false when no rule protects the default branch", () => {
    expect(
      conversationResolutionRequired(
        { defaultBranch: "main", defaultBranchProtectionRules: null },
        "main",
      ),
    ).toBe(false);
  });

  it("is unknown for another base branch", () => {
    expect(
      conversationResolutionRequired(
        {
          defaultBranch: "main",
          defaultBranchProtectionRules: {
            requiresConversationResolution: true,
          },
        },
        "release",
      ),
    ).toBeNull();
  });

  it("is unknown while the settings were read from an empty repository", () => {
    expect(
      conversationResolutionRequired(
        { defaultBranch: null, defaultBranchProtectionRules: null },
        null,
      ),
    ).toBeNull();
  });

  it("is unknown before the bot read the settings", () => {
    expect(conversationResolutionRequired(undefined, "main")).toBeNull();
    expect(
      conversationResolutionRequired({ defaultBranch: "main" }, "main"),
    ).toBeNull();
  });
});
