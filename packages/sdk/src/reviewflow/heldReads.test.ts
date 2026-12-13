import { describe, expect, it } from "vitest";
import type {
  PullRequestDetail,
  PullRequestDetailResponse,
  PullRequestEvent,
  PullRequestTimelineItem,
  PullRequestTimelineResponse,
} from "../api/pullRequest.ts";
import type { PullRequestField } from "./changedParts.ts";
import type { ReviewflowPrDetail } from "./client.ts";
import { heldReadShowsChange } from "./heldReads.ts";

const approvedAt = "2026-10-18T09:00:05Z";
const mergedAt = "2026-10-18T09:00:09Z";

/** only what the checks read: the rest of each object is left out */
const pr = (overrides: Partial<ReviewflowPrDetail>): ReviewflowPrDetail => {
  const fields: Partial<ReviewflowPrDetail> = {
    state: "open",
    closedAt: null,
    mergeable: "mergeable",
    labels: [],
    approvedBy: ["me"],
    changesRequestedBy: [],
    requestedReviewers: [],
    reRequestedReviewers: [],
    requestedTeams: [],
    reviewActivityAt: approvedAt,
    commentActivityAt: null,
    ...overrides,
  };
  return fields as ReviewflowPrDetail;
};

const detailRead = (
  overrides: Partial<PullRequestDetail>,
): PullRequestDetailResponse => {
  const pullRequest: Partial<PullRequestDetail> = {
    state: "open",
    mergeable: "mergeable",
    updatedAt: approvedAt,
    labels: [],
    reviews: [{ author: "me", state: "approved", submittedAt: approvedAt }],
    requestedReviewers: [],
    ...overrides,
  };
  const read: Partial<PullRequestDetailResponse> = {
    pullRequest: pullRequest as PullRequestDetail,
  };
  return read as PullRequestDetailResponse;
};

const event = (
  action: PullRequestEvent["action"],
  createdAt: string,
): PullRequestEvent => ({
  kind: "event",
  action,
  actor: null,
  subject: null,
  label: null,
  detail: null,
  createdAt,
});

const approvalReview: Partial<PullRequestTimelineItem & { kind: "review" }> = {
  kind: "review",
  state: "approved",
  createdAt: approvedAt,
  lastEditedAt: null,
};
const approval = approvalReview as PullRequestTimelineItem;

const timelineRead = (
  timeline: PullRequestTimelineItem[],
): PullRequestTimelineResponse => {
  const read: Partial<PullRequestTimelineResponse> = {
    timeline,
    timelineTruncated: false,
  };
  return read as PullRequestTimelineResponse;
};

const approvalFields: PullRequestField[] = [
  "reviewState",
  "approvedBy",
  "requestedReviewers",
  "reviewActivityAt",
];

describe("heldReadShowsChange", () => {
  it("keeps the reads made after the viewer's own approval", () => {
    const held = {
      detail: detailRead({}),
      timeline: timelineRead([approval]),
    };
    const change = { pr: pr({}), fields: approvalFields };
    expect(heldReadShowsChange("detail", change, held)).toBe(true);
    expect(heldReadShowsChange("timeline", change, held)).toBe(true);
  });

  it("reads again an approval the detail read predates", () => {
    const held = {
      detail: detailRead({ reviews: [], updatedAt: "2026-10-18T09:00:00Z" }),
      timeline: timelineRead([event("labeled", "2026-10-18T09:00:00Z")]),
    };
    const change = { pr: pr({}), fields: approvalFields };
    expect(heldReadShowsChange("detail", change, held)).toBe(false);
    expect(heldReadShowsChange("timeline", change, held)).toBe(false);
  });

  it("reads again a label the bot set after the read", () => {
    const held = {
      detail: detailRead({}),
      timeline: timelineRead([approval]),
    };
    const change = {
      pr: pr({ labels: ["approved"] }),
      fields: ["labels"] satisfies PullRequestField[],
    };
    expect(heldReadShowsChange("detail", change, held)).toBe(false);
    expect(heldReadShowsChange("timeline", change, held)).toBe(false);
  });

  it("reads again the timeline for a comment edited after the read", () => {
    const held = { detail: detailRead({}), timeline: timelineRead([approval]) };
    const change = {
      pr: pr({ commentActivityAt: "2026-10-18T09:00:07Z" }),
      fields: ["commentActivityAt"] satisfies PullRequestField[],
    };
    expect(heldReadShowsChange("timeline", change, held)).toBe(false);
  });

  it("keeps the reads made after a merge, its mergeability going with it", () => {
    const held = {
      detail: detailRead({
        state: "merged",
        mergeable: "unknown",
        updatedAt: mergedAt,
      }),
      timeline: timelineRead([
        approval,
        event("merged", mergedAt),
        event("closed", mergedAt),
      ]),
    };
    const change = {
      pr: pr({ state: "merged", closedAt: mergedAt, mergeable: "conflicting" }),
      fields: ["state", "mergeable", "closedAt"] satisfies PullRequestField[],
    };
    expect(heldReadShowsChange("detail", change, held)).toBe(true);
    expect(heldReadShowsChange("timeline", change, held)).toBe(true);
  });

  it("reads again what was never read, and any other part", () => {
    const change = { pr: pr({}), fields: approvalFields };
    const nothing = { detail: undefined, timeline: undefined };
    expect(heldReadShowsChange("detail", change, nothing)).toBe(false);
    expect(heldReadShowsChange("timeline", change, nothing)).toBe(false);
    expect(
      heldReadShowsChange(
        "checks",
        { pr: pr({}), fields: ["checks"] },
        { detail: detailRead({}), timeline: timelineRead([approval]) },
      ),
    ).toBe(false);
  });
});
