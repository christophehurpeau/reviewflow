import { describe, expect, it } from "vitest";
import { Query } from "mingo";
import { buildClosedPrsQuery, buildPrBucketQuery } from "./prBucketCriteria.ts";

// mongo criteria are typed as a partial model, dotted paths and $or are not in it
const criteriaOf = (...args: Parameters<typeof buildPrBucketQuery>): any =>
  buildPrBucketQuery(...args).criteria;

const orgWithTeams = {
  accountId: 1,
  teams: [{ id: 9, name: "dev", slug: "dev" }],
};
const orgWithoutTeams = { accountId: 1, teams: [] };
const otherOrg = { accountId: 2, teams: [{ id: 8, name: "ops", slug: "ops" }] };
const personalAccount = { accountId: 42, teams: [] };

const withTeams = { userId: 42, accounts: [orgWithTeams] };
const withoutTeams = { userId: 42, accounts: [orgWithoutTeams] };
const acrossOrgs = { userId: 42, accounts: [orgWithTeams, otherOrg] };
const withPersonalAccount = {
  userId: 42,
  accounts: [personalAccount, orgWithTeams],
};
const withoutAccount = { userId: 42, accounts: [] };

const buckets = [
  "requested-reviews",
  "re-requested-reviews",
  "ready-to-merge",
  "changes-requested",
  "drafts",
  "opened-missing-review-request",
  "waiting-for-review",
] as const;

describe("buildPrBucketQuery", () => {
  it("scopes every bucket to the org and to open pull requests", () => {
    for (const bucket of buckets) {
      const criteria = criteriaOf(bucket, withTeams);
      expect(criteria.isClosed).toBe(false);
      // the review buckets match teams per account, the owned ones span them
      const perAccount =
        bucket === "requested-reviews" || bucket === "re-requested-reviews";
      expect(criteria["account.id"]).toEqual(perAccount ? 1 : { $in: [1] });
    }
  });

  it("matches team review requests when the user belongs to a team", () => {
    const criteria = criteriaOf("requested-reviews", withTeams);

    expect(criteria["account.id"]).toBe(1);
    expect(criteria.$or).toEqual([
      { "reviews.reviewRequested.id": 42 },
      { "reviews.teamReviewRequested.id": { $in: [9] } },
    ]);
  });

  it("matches only direct review requests without a team", () => {
    const criteria = criteriaOf("requested-reviews", withoutTeams);

    expect(criteria.$or).toBeUndefined();
    expect(criteria["reviews.reviewRequested.id"]).toBe(42);
  });

  it("keeps teams attached to their own org across orgs", () => {
    const criteria = criteriaOf("requested-reviews", acrossOrgs);

    expect(criteria.$or).toEqual([
      {
        "account.id": 1,
        $or: [
          { "reviews.reviewRequested.id": 42 },
          { "reviews.teamReviewRequested.id": { $in: [9] } },
        ],
      },
      {
        "account.id": 2,
        $or: [
          { "reviews.reviewRequested.id": 42 },
          { "reviews.teamReviewRequested.id": { $in: [8] } },
        ],
      },
    ]);
  });

  it("spans every org of the owned buckets", () => {
    const criteria = criteriaOf("ready-to-merge", acrossOrgs);

    expect(criteria["account.id"]).toEqual({ $in: [1, 2] });
  });

  it("spans the personal account alongside the orgs", () => {
    expect(
      criteriaOf("ready-to-merge", withPersonalAccount)["account.id"],
    ).toEqual({ $in: [42, 1] });

    expect(criteriaOf("requested-reviews", withPersonalAccount).$or).toEqual([
      { "account.id": 42, "reviews.reviewRequested.id": 42 },
      {
        "account.id": 1,
        $or: [
          { "reviews.reviewRequested.id": 42 },
          { "reviews.teamReviewRequested.id": { $in: [9] } },
        ],
      },
    ]);
  });

  it("matches nothing when the user has no account", () => {
    for (const bucket of buckets) {
      expect(criteriaOf(bucket, withoutAccount)["account.id"]).toEqual({
        $in: [],
      });
    }
  });

  it("requires an approval and no pending review to be ready to merge", () => {
    const criteria = criteriaOf("ready-to-merge", withTeams);

    expect(criteria).toMatchObject({
      "reviews.approved": { $exists: true, $ne: [] },
      "reviews.changesRequested": { $exists: true, $eq: [] },
      "reviews.reviewRequested": { $exists: true, $eq: [] },
      "reviews.teamReviewRequested": { $exists: true, $eq: [] },
    });
  });

  it("asks for a pending request on a pull request reviewed before", () => {
    const criteria = criteriaOf("re-requested-reviews", withTeams);

    expect(criteria).toMatchObject({
      "account.id": 1,
      "reviews.reviewed.id": 42,
      isClosed: false,
      isDraft: false,
    });
  });

  it("keeps a first review apart from one asked again", () => {
    for (const context of [withTeams, withoutTeams, acrossOrgs]) {
      expect(criteriaOf("requested-reviews", context)["reviews.reviewed.id"]) //
        .toEqual({ $ne: 42 });
      expect(
        criteriaOf("re-requested-reviews", context)["reviews.reviewed.id"],
      ).toBe(42);
    }
  });

  /**
   * The one failure shape shape assertions cannot catch: a pull request listed
   * under both sections at once, or under neither, over every combination of
   * what github can say. Evaluated rather than compared.
   */
  describe("the two review buckets partition the requested reviews", () => {
    interface PrState {
      reviewRequested: boolean;
      teamReviewRequested: boolean;
      reviewedBefore: boolean;
    }

    /** the fields of a `ReviewflowPr` the two criteria read, as mingo wants it */
    type PrDocument = Record<string, unknown>;

    const buildPr = ({
      reviewRequested,
      teamReviewRequested,
      reviewedBefore,
    }: PrState): PrDocument => ({
      account: { id: 1, login: "reviewflow", type: "Organization" },
      isClosed: false,
      isDraft: false,
      reviews: {
        reviewRequested: reviewRequested ? [{ id: 42, login: "chris" }] : [],
        teamReviewRequested: teamReviewRequested
          ? [{ id: 9, name: "dev" }]
          : [],
        approved: [],
        changesRequested: [],
        dismissed: [],
        commented: [],
        reviewed: reviewedBefore ? [{ id: 42, login: "chris" }] : [],
      },
    });

    const matches = (
      bucket: "re-requested-reviews" | "requested-reviews",
      pr: PrDocument,
    ) => new Query(criteriaOf(bucket, withTeams)).test(pr);

    const booleans = [false, true];

    for (const reviewRequested of booleans) {
      for (const teamReviewRequested of booleans) {
        for (const reviewedBefore of booleans) {
          const state = {
            reviewRequested,
            teamReviewRequested,
            reviewedBefore,
          };
          const requested = reviewRequested || teamReviewRequested;

          it(`requested=${reviewRequested} team=${teamReviewRequested} reviewedBefore=${reviewedBefore}`, () => {
            const pr = buildPr(state);

            expect(matches("requested-reviews", pr)).toBe(
              requested && !reviewedBefore,
            );
            expect(matches("re-requested-reviews", pr)).toBe(
              requested && reviewedBefore,
            );
          });
        }
      }
    }
  });

  /** documents written before the field existed carry no `reviewed` at all */
  it("treats a pull request without the field as never reviewed", () => {
    const pr = {
      account: { id: 1 },
      isClosed: false,
      isDraft: false,
      reviews: { reviewRequested: [{ id: 42 }], teamReviewRequested: [] },
    };

    expect(new Query(criteriaOf("requested-reviews", withTeams)).test(pr)).toBe(
      true,
    );
    expect(
      new Query(criteriaOf("re-requested-reviews", withTeams)).test(pr),
    ).toBe(false);
  });

  /**
   * github lets a team the author belongs to be requested on their own pull
   * request, and a reply in a review thread lists the author as a reviewer
   */
  describe("leaves the author out of the review buckets", () => {
    const buildTeamRequestedPr = (
      creatorId: number,
      reviewedBefore: boolean,
    ) => ({
      account: { id: 1 },
      isClosed: false,
      isDraft: false,
      creator: { id: creatorId, login: "author" },
      reviews: {
        reviewRequested: [],
        teamReviewRequested: [{ id: 9, name: "dev" }],
        reviewed: reviewedBefore ? [{ id: 42, login: "chris" }] : [],
      },
    });

    for (const reviewedBefore of [false, true]) {
      it(`reviewedBefore=${reviewedBefore}`, () => {
        const ownPr = buildTeamRequestedPr(42, reviewedBefore);
        const someoneElsesPr = buildTeamRequestedPr(7, reviewedBefore);
        const bucket = reviewedBefore
          ? "re-requested-reviews"
          : "requested-reviews";

        expect(new Query(criteriaOf(bucket, withTeams)).test(ownPr)).toBe(
          false,
        );
        expect(
          new Query(criteriaOf(bucket, withTeams)).test(someoneElsesPr),
        ).toBe(true);
      });
    }
  });

  describe("owned buckets match the author and the assignees", () => {
    const buildOpenedPr = ({
      creatorId,
      assigneeIds,
      reviewRequested = false,
    }: {
      creatorId: number;
      assigneeIds: number[];
      reviewRequested?: boolean;
    }) => ({
      account: { id: 1 },
      isClosed: false,
      isDraft: false,
      creator: { id: creatorId, login: "author" },
      assignees: assigneeIds.map((id) => ({ id, login: `user-${id}` })),
      reviews: {
        reviewRequested: reviewRequested ? [{ id: 7, login: "reviewer" }] : [],
        teamReviewRequested: [],
        approved: [],
        changesRequested: [],
      },
    });

    const matches = (
      bucket: (typeof buckets)[number],
      pr: Record<string, unknown>,
    ) => new Query(criteriaOf(bucket, withTeams)).test(pr);

    it("matches the author when nobody is assigned", () => {
      expect(
        matches(
          "opened-missing-review-request",
          buildOpenedPr({ creatorId: 42, assigneeIds: [] }),
        ),
      ).toBe(true);
    });

    it("matches the author when someone else is assigned", () => {
      expect(
        matches(
          "opened-missing-review-request",
          buildOpenedPr({ creatorId: 42, assigneeIds: [5] }),
        ),
      ).toBe(true);
    });

    it("matches an assignee who is not the author", () => {
      expect(
        matches(
          "opened-missing-review-request",
          buildOpenedPr({ creatorId: 5, assigneeIds: [42] }),
        ),
      ).toBe(true);
    });

    it("leaves out a pull request the user neither authored nor is assigned to", () => {
      expect(
        matches(
          "opened-missing-review-request",
          buildOpenedPr({ creatorId: 5, assigneeIds: [6] }),
        ),
      ).toBe(false);
    });

    /** the bucket carries its own `$or`, which must not replace the ownership one */
    it("keeps both conditions of waiting-for-review", () => {
      expect(
        matches(
          "waiting-for-review",
          buildOpenedPr({
            creatorId: 42,
            assigneeIds: [],
            reviewRequested: true,
          }),
        ),
      ).toBe(true);
      expect(
        matches(
          "waiting-for-review",
          buildOpenedPr({
            creatorId: 5,
            assigneeIds: [6],
            reviewRequested: true,
          }),
        ),
      ).toBe(false);
      expect(
        matches(
          "waiting-for-review",
          buildOpenedPr({ creatorId: 42, assigneeIds: [] }),
        ),
      ).toBe(false);
    });
  });

  it("only returns drafts owned by the user", () => {
    const criteria = criteriaOf("drafts", withTeams);

    expect(criteria).toMatchObject({
      $and: [{ $or: [{ "assignees.id": 42 }, { "creator.id": 42 }] }],
      isDraft: true,
    });
  });

  it("excludes drafts from the buckets about open pull requests", () => {
    for (const bucket of [
      "requested-reviews",
      "re-requested-reviews",
      "ready-to-merge",
      "changes-requested",
      "opened-missing-review-request",
      "waiting-for-review",
    ] as const) {
      expect(buildPrBucketQuery(bucket, withTeams).criteria.isDraft).toBe(
        false,
      );
    }
  });

  /**
   * `Sort` is a `Record<string, -1 | 1>`, so a mistyped path typechecks and
   * then sorts on nothing at all. The dated fields `ReviewflowPr` declares,
   * kept in step with it by hand.
   */
  it("sorts every bucket on a field the model declares", () => {
    const modelDatedPaths = new Set([
      "created",
      "updated",
      "flowDates.createdAt",
      "flowDates.openedAt",
      "flowDates.readyAt",
      "flowDates.reviewStartedAt",
      "flowDates.firstReviewedAt",
      "flowDates.approvedAt",
      "flowDates.closedAt",
    ]);

    for (const bucket of buckets) {
      const { sort } = buildPrBucketQuery(bucket, withTeams);
      for (const path of Object.keys(sort)) {
        expect(modelDatedPaths).toContain(path);
      }
    }
  });

  it("sorts the review buckets by when the pull request opened", () => {
    for (const bucket of [
      "requested-reviews",
      "re-requested-reviews",
    ] as const) {
      expect(buildPrBucketQuery(bucket, withTeams).sort).toEqual({
        "flowDates.openedAt": -1,
        created: -1,
      });
    }
  });
});

describe("buildClosedPrsQuery", () => {
  const closedPr = (overrides: Record<string, unknown>) => ({
    account: { id: 1 },
    isClosed: true,
    ...overrides,
  });
  const matches = (pr: Record<string, unknown>): boolean =>
    new Query(buildClosedPrsQuery(withTeams).criteria).test(pr);

  it("matches what the user created, is assigned to or reviewed", () => {
    expect(matches(closedPr({ creator: { id: 42 } }))).toBe(true);
    expect(matches(closedPr({ assignees: [{ id: 42 }] }))).toBe(true);
    expect(matches(closedPr({ reviews: { reviewed: [{ id: 42 }] } }))).toBe(
      true,
    );
  });

  it("leaves out a request the user never answered", () => {
    expect(
      matches(closedPr({ reviews: { reviewRequested: [{ id: 42 }] } })),
    ).toBe(false);
  });

  it("leaves out open pull requests and other accounts", () => {
    expect(matches(closedPr({ creator: { id: 42 }, isClosed: false }))).toBe(
      false,
    );
    expect(matches(closedPr({ creator: { id: 42 }, account: { id: 2 } }))).toBe(
      false,
    );
  });

  it("lists the most recently closed first", () => {
    expect(buildClosedPrsQuery(withTeams).sort).toEqual({
      "flowDates.closedAt": -1,
      created: -1,
    });
  });
});
