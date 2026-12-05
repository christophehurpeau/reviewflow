import { describe, expect, it } from "vitest";
import type { AutoMergeOfferParams } from "./auto-merge-offer.ts";
import { autoMergeOffer } from "./auto-merge-offer.ts";

const label = ":vertical_traffic_light: automerge";

const blocked: AutoMergeOfferParams["pullRequest"] = {
  autoMerge: null,
  labels: [],
  mergeMethods: ["squash", "merge"],
  mergeState: "blocked",
  viewerCanEnableAutoMerge: true,
  viewerCanDisableAutoMerge: false,
};

const offer = (
  overrides: Partial<AutoMergeOfferParams> = {},
): ReturnType<typeof autoMergeOffer> =>
  autoMergeOffer({
    pullRequest: blocked,
    blockReason: "Blocked: an approving review is required.",
    reviewflowPr: { automergeLabel: label },
    reviewflowReading: false,
    ...overrides,
  });

describe("autoMergeOffer", () => {
  it("offers reviewflow's label on a blocked pull request", () => {
    expect(offer()).toEqual({
      kind: "available",
      via: { kind: "reviewflow", label },
    });
  });

  it("falls back to GitHub's auto-merge without reviewflow or its label", () => {
    expect(offer({ reviewflowPr: null })).toEqual({
      kind: "available",
      via: { kind: "github" },
    });
    expect(offer({ reviewflowPr: { automergeLabel: null } })).toEqual({
      kind: "available",
      via: { kind: "github" },
    });
  });

  it("waits for reviewflow while it is read, rather than picking GitHub's", () => {
    expect(offer({ reviewflowPr: null, reviewflowReading: true })).toEqual({
      kind: "unavailable",
      reason: "Reading reviewflow…",
    });
  });

  it("offers nothing once the pull request can be merged: the merge button is back", () => {
    expect(
      offer({
        pullRequest: { ...blocked, mergeState: "clean" },
        blockReason: null,
      }),
    ).toEqual({ kind: "none" });
  });

  it("offers nothing on a conflict, a draft, or when GitHub refuses the viewer", () => {
    expect(offer({ pullRequest: { ...blocked, mergeState: "dirty" } })).toEqual(
      { kind: "none" },
    );
    expect(offer({ pullRequest: { ...blocked, mergeState: "draft" } })).toEqual(
      { kind: "none" },
    );
    expect(
      offer({ pullRequest: { ...blocked, viewerCanEnableAutoMerge: false } }),
    ).toEqual({ kind: "none" });
  });

  it("says reviewflow was asked while its label waits for GitHub's auto-merge", () => {
    expect(
      offer({
        pullRequest: {
          ...blocked,
          labels: [{ name: label, color: "", description: null }],
        },
      }),
    ).toEqual({ kind: "requested", label });
  });

  it("shows the auto-merge set, cancelled the way it was asked for", () => {
    const autoMerge = {
      method: "squash" as const,
      enabledBy: "reviewflow[bot]",
      enabledAt: null,
    };
    expect(
      offer({
        pullRequest: {
          ...blocked,
          autoMerge,
          labels: [{ name: label, color: "", description: null }],
          viewerCanDisableAutoMerge: true,
        },
      }),
    ).toEqual({
      kind: "enabled",
      autoMerge,
      cancelVia: { kind: "reviewflow", label },
    });
    expect(
      offer({
        pullRequest: { ...blocked, autoMerge, viewerCanDisableAutoMerge: true },
      }),
    ).toEqual({ kind: "enabled", autoMerge, cancelVia: { kind: "github" } });
    expect(offer({ pullRequest: { ...blocked, autoMerge } })).toEqual({
      kind: "enabled",
      autoMerge,
      cancelVia: null,
    });
  });
});
