import { describe, expect, it, vi } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { defaultPrAccountOptions } from "@reviewflow/core";
import type { KnownBlock } from "@slack/web-api";
import {
  type GithubSearchResponse,
  allocateRowBudget,
  buildBlocksForDataFromGithubAndMongo,
  buildBlocksForDataFromMongo,
  createBlocksForDataFromMongoPr,
  maxHomeBlocks,
} from "./homeHelpers.ts";

const createMockPr = (overrides: Partial<ReviewflowPr> = {}): ReviewflowPr => ({
  _id: "1",
  account: { id: 1, login: "org", type: "Organization" },
  repo: { id: 1, name: "repo" },
  pr: { number: 1 },
  commentId: 0,
  title: "My PR",
  isDraft: false,
  isClosed: false,
  reviews: {
    approved: [],
    changesRequested: [],
    reviewRequested: [],
    teamReviewRequested: [],
    dismissed: [],
    commented: [],
  },
  assignees: [
    { id: 10, login: "bob", avatar_url: "https://example.com/b.png" },
  ],
  flowDates: {
    createdAt: new Date("2020-01-01T00:00:00Z"),
    openedAt: new Date("2020-01-01T00:00:00Z"),
  },
  creator: {
    id: 11,
    login: "alice",
    avatar_url: "https://example.com/a.png",
  },
  created: new Date("2020-01-01T00:00:00Z"),
  updated: new Date("2020-01-01T00:00:00Z"),
  ...overrides,
});

const createGithubResponse = (items: unknown[]): GithubSearchResponse =>
  ({
    headers: {},
    status: 200,
    url: "https://api.github.com/search/issues",
    data: {
      total_count: items.length,
      incomplete_results: false,
      items,
    },
  }) as unknown as GithubSearchResponse;

const viewer = { id: 10, login: "bob", teamIds: [] };

const accountOptions = {
  ...defaultPrAccountOptions,
  automergeLabel: "automerge",
  checksAllowedToFail: [],
};

describe("homeHelpers", () => {
  it("createBlocksForDataFromMongoPr returns section and context for a PR with assignee", () => {
    const mockPr = createMockPr();

    const blocks = createBlocksForDataFromMongoPr(
      mockPr,
      viewer,
      accountOptions,
    );
    expect(blocks).toHaveLength(2);
    const section = blocks[0]!;
    if (section.type !== "section") throw new Error("expected section block");

    const context = blocks[1]!;
    if (context.type !== "context") throw new Error("expected context block");

    expect(
      context.elements.some(
        (e: any) =>
          e.type === "image" && e.image_url === "https://example.com/b.png",
      ),
    ).toBe(true);
  });

  it("createBlocksForDataFromMongoPr renders a plain pr", () => {
    expect(
      createBlocksForDataFromMongoPr(createMockPr(), viewer, accountOptions),
    ).toMatchInlineSnapshot(`
        [
          {
            "text": {
              "text": "<https://github.com/org/repo/pull/1|repo#1> · *<https://github.com/org/repo/pull/1|My PR>*",
              "type": "mrkdwn",
            },
            "type": "section",
          },
          {
            "elements": [
              {
                "alt_text": "alice",
                "image_url": "https://example.com/a.png",
                "type": "image",
              },
              {
                "alt_text": "bob",
                "image_url": "https://example.com/b.png",
                "type": "image",
              },
              {
                "text": "by @alice · assigned to _you_",
                "type": "mrkdwn",
              },
              {
                "text": "opened Jan 1, 2020, 12:00 AM",
                "type": "mrkdwn",
              },
            ],
            "type": "context",
          },
        ]
      `);
  });

  it("createBlocksForDataFromMongoPr renders every field it knows", () => {
    const mockPr = createMockPr({
      isDraft: true,
      title: "Fix flaky worker retry loop",
      changesInformation: { changedFiles: 5, additions: 120, deletions: 8 },
      checksConclusion: {
        "1_ci/build": { name: "ci/build", conclusion: "failure" },
        "1_ci/test": { name: "ci/test", conclusion: "success" },
      },
      statusesConclusion: {
        lint: { context: "lint", state: "failure" },
      },
      lintStatuses: [
        {
          name: "notion-ticket",
          status: {
            type: "success",
            inBody: true,
            title: "✓ Notion ticket: GEN-1234",
            summary: "[GEN-1234](https://www.notion.so/reviewflow/GEN-1234)",
            url: "https://www.notion.so/reviewflow/GEN-1234",
          },
        },
        {
          name: "lint-pr",
          status: { type: "failure", title: "Title is invalid", summary: "" },
        },
      ],
      reviews: {
        approved: [{ id: 12, login: "dan" }],
        changesRequested: [{ id: 13, login: "erin" }],
        reviewRequested: [
          { id: 10, login: "bob" },
          { id: 14, login: "carol" },
        ],
        teamReviewRequested: [{ id: 20, name: "core" }],
        dismissed: [],
        commented: [],
        reviewed: [{ id: 14, login: "carol" }],
      },
      flowDates: {
        createdAt: new Date("2020-01-01T00:00:00Z"),
        openedAt: new Date("2020-01-01T00:00:00Z"),
        approvedAt: new Date("2020-01-02T09:12:00Z"),
      },
    });

    expect(createBlocksForDataFromMongoPr(mockPr, viewer, accountOptions))
      .toMatchInlineSnapshot(`
        [
          {
            "text": {
              "text": "<https://github.com/org/repo/pull/1|repo#1> · <https://www.notion.so/reviewflow/GEN-1234|GEN-1234> · *<https://github.com/org/repo/pull/1|Fix flaky worker retry loop>* · <https://github.com/org/repo/pull/1/files|5 files (+120 −8)>",
              "type": "mrkdwn",
            },
            "type": "section",
          },
          {
            "elements": [
              {
                "alt_text": "alice",
                "image_url": "https://example.com/a.png",
                "type": "image",
              },
              {
                "alt_text": "bob",
                "image_url": "https://example.com/b.png",
                "type": "image",
              },
              {
                "text": "by @alice · assigned to _you_",
                "type": "mrkdwn",
              },
              {
                "text": "*checks failed: \`ci/build\`, \`lint\` · pr lint failed* · changes requested by @erin · _draft_ · approved by @dan · awaiting _you_, @carol, #core",
                "type": "mrkdwn",
              },
              {
                "text": "approved Jan 2, 2020, 9:12 AM",
                "type": "mrkdwn",
              },
            ],
            "type": "context",
          },
        ]
      `);
  });

  it("createBlocksForDataFromMongoPr states the unresolved threads", () => {
    const thread = (rootCommentId: number) => ({
      rootCommentId,
      url: `https://github.com/org/repo/pull/1#discussion_r${rootCommentId}`,
      path: "src/a.ts",
      authorLogin: "carol",
      reviewId: 1,
    });
    const blocks = createBlocksForDataFromMongoPr(
      createMockPr({ unresolvedThreads: [thread(1), thread(2)] }),
      viewer,
      accountOptions,
    );

    expect(JSON.stringify(blocks)).toContain("2 unresolved threads");
  });

  /**
   * slack cannot act as the reviewer, so the link hands the webapp the pull
   * request id and lets it start the review and forward to github.
   */
  it("createBlocksForDataFromMongoPr links to the webapp to start the review", () => {
    vi.stubEnv("REVIEWFLOW_APP_URL", "https://reviewflow.example");

    const [section] = createBlocksForDataFromMongoPr(
      createMockPr({ _id: "pr 1/2" }),
      viewer,
      accountOptions,
      { showStartReview: true },
    );
    if (section?.type !== "section") throw new Error("expected section block");

    expect(section.text?.text).toContain(
      "<https://reviewflow.example/start-review?prId=pr%201%2F2|Start the review>",
    );
  });

  it("createBlocksForDataFromMongoPr keeps the link out by default", () => {
    const [section] = createBlocksForDataFromMongoPr(
      createMockPr(),
      viewer,
      accountOptions,
    );
    if (section?.type !== "section") throw new Error("expected section block");

    expect(section.text?.text).not.toContain("Start the review");
  });

  it("createBlocksForDataFromMongoPr drops what the section already states", () => {
    const mockPr = createMockPr({
      isDraft: true,
      checksConclusion: {
        "1_ci/build": { name: "ci/build", conclusion: "success" },
      },
      reviews: {
        approved: [],
        changesRequested: [],
        reviewRequested: [{ id: 10, login: "bob" }],
        teamReviewRequested: [],
        dismissed: [],
        commented: [],
        reviewed: [{ id: 10, login: "bob" }],
      },
    });

    expect(
      createBlocksForDataFromMongoPr(mockPr, viewer, accountOptions, {
        showDraft: false,
        showPassedChecks: false,
        showReRequests: false,
      }),
    ).toMatchInlineSnapshot(`
      [
        {
          "text": {
            "text": "<https://github.com/org/repo/pull/1|repo#1> · *<https://github.com/org/repo/pull/1|My PR>*",
            "type": "mrkdwn",
          },
          "type": "section",
        },
        {
          "elements": [
            {
              "alt_text": "alice",
              "image_url": "https://example.com/a.png",
              "type": "image",
            },
            {
              "alt_text": "bob",
              "image_url": "https://example.com/b.png",
              "type": "image",
            },
            {
              "text": "by @alice · assigned to _you_",
              "type": "mrkdwn",
            },
            {
              "text": "opened Jan 1, 2020, 12:00 AM",
              "type": "mrkdwn",
            },
          ],
          "type": "context",
        },
      ]
    `);
  });

  /** naming the viewer on their own pull request tells them nothing */
  it("createBlocksForDataFromMongoPr hides owners that are only the viewer", () => {
    const mockPr = createMockPr({
      creator: {
        id: 10,
        login: "bob",
        avatar_url: "https://example.com/b.png",
      },
      assignees: [
        { id: 10, login: "bob", avatar_url: "https://example.com/b.png" },
      ],
    });

    const [, context] = createBlocksForDataFromMongoPr(
      mockPr,
      viewer,
      accountOptions,
    );
    if (context?.type !== "context") throw new Error("expected context block");

    expect(context.elements).toMatchInlineSnapshot(`
      [
        {
          "text": "opened Jan 1, 2020, 12:00 AM",
          "type": "mrkdwn",
        },
      ]
    `);
  });

  it("createBlocksForDataFromMongoPr caps the failed check names", () => {
    const mockPr = createMockPr({
      checksConclusion: Object.fromEntries(
        Array.from({ length: 12 }, (_, index) => [
          `1_check-${index}`,
          { name: `check-${index}`, conclusion: "failure" },
        ]),
      ),
    });

    const [, context] = createBlocksForDataFromMongoPr(
      mockPr,
      viewer,
      accountOptions,
    );
    if (context?.type !== "context") throw new Error("expected context block");
    // the two avatars and the owners label come first
    expect(
      (context.elements[3] as { text: string }).text,
    ).toMatchInlineSnapshot(
      // oxlint-disable-next-line @pob/no-useless-template-literal -- vitest writes inline snapshots as template literals
      `"*checks failed: \`check-0\`, \`check-1\`, \`check-2\`, \`check-3\`, \`check-4\`, \`check-5\`, \`check-6\`, \`check-7\`, \`check-8\` +3*"`,
    );
  });

  it("createBlocksForDataFromMongoPr escapes a failed check name", () => {
    const mockPr = createMockPr({
      checksConclusion: {
        "1_evil": {
          name: "a` <https://evil.example|Start the review> <!here> & `b",
          conclusion: "failure",
        },
      },
    });

    const [, context] = createBlocksForDataFromMongoPr(
      mockPr,
      viewer,
      accountOptions,
    );
    if (context?.type !== "context") throw new Error("expected context block");
    expect(
      (context.elements[3] as { text: string }).text,
    ).toMatchInlineSnapshot(
      "\"*check failed: `a' &lt;https://evil.example|Start the review&gt; &lt;!here&gt; &amp; 'b`*\"",
    );
  });

  it("createBlocksForDataFromMongoPr escapes a requested team name", () => {
    const mockPr = createMockPr({
      reviews: {
        ...createMockPr({}).reviews,
        teamReviewRequested: [{ id: 1, name: "<!channel> & co" }],
      },
    });

    const texts = JSON.stringify(
      createBlocksForDataFromMongoPr(mockPr, viewer, accountOptions),
    );
    expect(texts).toContain("#&lt;!channel&gt; &amp; co");
    expect(texts).not.toContain("<!channel>");
  });

  it("createBlocksForDataFromMongoPr keeps every text under slack's limit", () => {
    const mockPr = createMockPr({
      checksConclusion: Object.fromEntries(
        Array.from({ length: 9 }, (_, index) => [
          `1_${index}`,
          { name: `${index}${"&".repeat(3000)}`, conclusion: "failure" },
        ]),
      ),
      reviews: {
        ...createMockPr({}).reviews,
        teamReviewRequested: Array.from({ length: 100 }, (_, id) => ({
          id,
          name: `team-${id}-${"&".repeat(100)}`,
        })),
      },
    } as any);

    const [, context] = createBlocksForDataFromMongoPr(
      mockPr,
      viewer,
      accountOptions,
    );
    if (context?.type !== "context") throw new Error("expected context block");
    const texts = context.elements.flatMap((element) =>
      "text" in element ? [element.text] : [],
    );
    texts.forEach((text) => {
      expect(text.length).toBeLessThanOrEqual(3000);
      expect(text).not.toMatch(/&(?!amp;)/);
    });
    expect(texts.join("")).toContain("check");
  });

  it("buildBlocksForDataFromMongo wraps rows in a titled section", () => {
    expect(
      buildBlocksForDataFromMongo({
        accountOptions,
        viewer,
        title: ":eyes: Requested reviews",
        results: [createMockPr()],
      }),
    ).toMatchInlineSnapshot(`
      [
        {
          "text": {
            "text": "*:eyes: Requested reviews*",
            "type": "mrkdwn",
          },
          "type": "section",
        },
        {
          "type": "divider",
        },
        {
          "text": {
            "text": "<https://github.com/org/repo/pull/1|repo#1> · *<https://github.com/org/repo/pull/1|My PR>*",
            "type": "mrkdwn",
          },
          "type": "section",
        },
        {
          "elements": [
            {
              "alt_text": "alice",
              "image_url": "https://example.com/a.png",
              "type": "image",
            },
            {
              "alt_text": "bob",
              "image_url": "https://example.com/b.png",
              "type": "image",
            },
            {
              "text": "by @alice · assigned to _you_",
              "type": "mrkdwn",
            },
            {
              "text": "opened Jan 1, 2020, 12:00 AM",
              "type": "mrkdwn",
            },
          ],
          "type": "context",
        },
        {
          "elements": [
            {
              "alt_text": "placeholder",
              "image_url": "https://api.slack.com/img/blocks/bkb_template_images/placeholder.png",
              "type": "image",
            },
          ],
          "type": "context",
        },
      ]
    `);
  });

  it("buildBlocksForDataFromGithubAndMongo uses github items when mongo empty", () => {
    const githubResponse = createGithubResponse([
      {
        number: 2,
        repository_url: "https://api.github.com/repos/org/repo",
        html_url: "https://github.com/org/repo/pull/2",
        draft: false,
        title: "Other PR",
        user: { login: "carol", avatar_url: "https://example.com/c.png" },
      },
    ]);

    const blocks = buildBlocksForDataFromGithubAndMongo({
      accountOptions,
      viewer,
      title: ":eyes:",
      response: githubResponse,
    });
    // should include section for the PR and a context block with user
    const hasPrSection = blocks.some(
      (b) =>
        b.type === "section" &&
        b.text?.type === "mrkdwn" &&
        b.text?.text.includes("repo#2"),
    );
    expect(hasPrSection).toBe(true);
    const hasContextWithImage = blocks.some(
      (b) =>
        (b.type === "context" &&
          b.elements?.some(
            (e: any) =>
              e.type === "image" && e.image_url === "https://example.com/c.png",
          )) ??
        false,
    );
    expect(hasContextWithImage).toBe(true);
  });

  describe("a pull request only github knows about", () => {
    const githubOnlyResponse = createGithubResponse([
      {
        number: 2,
        repository_url: "https://api.github.com/repos/org/repo",
        html_url: "https://github.com/org/repo/pull/2",
        draft: false,
        title: "Other PR",
        user: { login: "carol" },
      },
    ]);

    const hasUntrackedRow = (blocks: KnownBlock[]): boolean =>
      blocks.some(
        (block) =>
          block.type === "section" &&
          block.text?.type === "mrkdwn" &&
          block.text.text.includes("_not tracked by reviewflow_"),
      );

    it("marks the row as untracked", () => {
      const blocks = buildBlocksForDataFromGithubAndMongo({
        accountOptions,
        viewer,
        title: ":eyes:",
        response: githubOnlyResponse,
      });

      expect(hasUntrackedRow(blocks)).toBe(true);
    });

    it("reports it to the caller", () => {
      const onUntrackedPr = vi.fn();

      buildBlocksForDataFromGithubAndMongo({
        accountOptions,
        viewer,
        title: ":eyes:",
        response: githubOnlyResponse,
        onUntrackedPr,
      });

      expect(onUntrackedPr).toHaveBeenCalledWith({
        repoFullName: "org/repo",
        number: 2,
        url: "https://github.com/org/repo/pull/2",
      });
    });

    it("says nothing when mongo has the pull request", () => {
      const onUntrackedPr = vi.fn();

      const blocks = buildBlocksForDataFromGithubAndMongo({
        accountOptions,
        viewer,
        title: ":eyes:",
        response: githubOnlyResponse,
        mongoResults: [createMockPr({ pr: { number: 2 }, title: "Other PR" })],
        onUntrackedPr,
      });

      expect(onUntrackedPr).not.toHaveBeenCalled();
      expect(hasUntrackedRow(blocks)).toBe(false);
    });
  });

  describe("a pull request another section already renders", () => {
    const createItem = (number: number): unknown => ({
      number,
      repository_url: "https://api.github.com/repos/org/repo",
      html_url: `https://github.com/org/repo/pull/${number}`,
      draft: false,
      title: `PR ${number}`,
      user: { login: "carol" },
    });

    const excludedResults = [createMockPr({ _id: "2", pr: { number: 2 } })];

    const sectionTexts = (blocks: KnownBlock[]): string[] =>
      blocks.flatMap((block) =>
        block.type === "section" && block.text?.type === "mrkdwn"
          ? [block.text.text]
          : [],
      );

    it("drops its row instead of reporting it as untracked", () => {
      const onUntrackedPr = vi.fn();

      const texts = sectionTexts(
        buildBlocksForDataFromGithubAndMongo({
          accountOptions,
          viewer,
          title: ":eyes:",
          response: createGithubResponse([createItem(2), createItem(3)]),
          excludedResults,
          onUntrackedPr,
        }),
      );

      expect(texts.some((text) => text.includes("repo#2"))).toBe(false);
      expect(texts.some((text) => text.includes("repo#3"))).toBe(true);
      expect(onUntrackedPr).toHaveBeenCalledTimes(1);
      expect(onUntrackedPr).toHaveBeenCalledWith(
        expect.objectContaining({ number: 3 }),
      );
    });

    it("does not count it in the rows left over", () => {
      const blocks = buildBlocksForDataFromGithubAndMongo({
        accountOptions,
        viewer,
        title: ":eyes:",
        response: createGithubResponse([createItem(2), createItem(3)]),
        excludedResults,
      });

      expect(
        blocks.some(
          (block) =>
            block.type === "context" &&
            block.elements.some(
              (element: any) =>
                element.type === "mrkdwn" && element.text.includes("more"),
            ),
        ),
      ).toBe(false);
    });

    it("renders no section when it is the only result", () => {
      expect(
        buildBlocksForDataFromGithubAndMongo({
          accountOptions,
          viewer,
          title: ":eyes:",
          response: createGithubResponse([createItem(2)]),
          excludedResults,
        }),
      ).toEqual([]);
    });
  });

  it("buildBlocksForDataFromGithubAndMongo reports a github outage", () => {
    expect(
      buildBlocksForDataFromGithubAndMongo({
        accountOptions,
        viewer,
        title: ":eyes: Requested reviews",
        response: undefined,
      }),
    ).toMatchInlineSnapshot(`
      [
        {
          "text": {
            "text": "*:eyes: Requested reviews*",
            "type": "mrkdwn",
          },
          "type": "section",
        },
        {
          "type": "divider",
        },
        {
          "text": {
            "text": "No response from GitHub",
            "type": "plain_text",
          },
          "type": "section",
        },
      ]
    `);
  });

  it("buildBlocksForDataFromGithubAndMongo reports a github error shape", () => {
    expect(
      buildBlocksForDataFromGithubAndMongo({
        accountOptions,
        viewer,
        title: ":eyes: Requested reviews",
        response: { error: "boom" } as unknown as GithubSearchResponse,
      }),
    ).toMatchInlineSnapshot(`
      [
        {
          "text": {
            "text": "*:eyes: Requested reviews*",
            "type": "mrkdwn",
          },
          "type": "section",
        },
        {
          "type": "divider",
        },
        {
          "text": {
            "text": "Error from GitHub",
            "type": "plain_text",
          },
          "type": "section",
        },
      ]
    `);
  });

  /** the rows the budget cut still have to be reachable from the home */
  it("buildBlocksForDataFromMongo links to the webapp for the rows it drops", () => {
    vi.stubEnv("REVIEWFLOW_APP_URL", "https://reviewflow.example");

    const blocks = buildBlocksForDataFromMongo({
      accountOptions,
      viewer,
      title: ":eyes: Requested reviews",
      results: [createMockPr(), createMockPr(), createMockPr()],
      limit: 1,
    });

    // the last block is the spacer closing the section
    expect(blocks.at(-2)).toMatchInlineSnapshot(`
      {
        "elements": [
          {
            "text": "<https://reviewflow.example/prs|+2 more>",
            "type": "mrkdwn",
          },
        ],
        "type": "context",
      }
    `);
  });

  it("buildBlocksForDataFromMongo says nothing more when every row fits", () => {
    const blocks = buildBlocksForDataFromMongo({
      accountOptions,
      viewer,
      title: ":eyes: Requested reviews",
      results: [createMockPr()],
      limit: 1,
    });

    expect(JSON.stringify(blocks)).not.toContain("more");
  });

  describe("allocateRowBudget", () => {
    /** title, divider, trailing spacer, and the `+X more` truncation may need */
    const blocksPerSection = 4;
    const blocksPerRow = 2;

    const blocksSpent = (counts: number[], allocated: number[]): number => {
      let total = 0;
      for (const [index, count] of counts.entries()) {
        if (count === 0) continue;
        total += blocksPerSection + blocksPerRow * allocated[index]!;
      }
      return total;
    };

    it("gives every section all of its rows when they fit", () => {
      const counts = [2, 3, 1];

      expect(allocateRowBudget(counts, maxHomeBlocks)).toEqual(counts);
    });

    it("ignores the sections that hold nothing", () => {
      expect(allocateRowBudget([0, 2, 0], maxHomeBlocks)).toEqual([0, 2, 0]);
    });

    it("stays under the budget it is given", () => {
      const counts = [40, 40, 40, 40, 40, 40, 40];
      const allocated = allocateRowBudget(counts, maxHomeBlocks - 3);

      expect(blocksSpent(counts, allocated)).toBeLessThanOrEqual(
        maxHomeBlocks - 3,
      );
    });

    /**
     * The home ranks its sections, so a bucket that alone exceeds the budget
     * must not push the ones after it off the view entirely.
     */
    it("serves the later sections before filling the first one", () => {
      const allocated = allocateRowBudget([40, 2, 2], 40);

      expect(allocated).toEqual([10, 2, 2]);
    });

    it("leaves nothing to a budget too small for any row", () => {
      expect(allocateRowBudget([5, 5], 6)).toEqual([0, 0]);
    });
  });

  describe("failed check links", () => {
    const contextTexts = (pr: ReviewflowPr): string =>
      JSON.stringify(
        createBlocksForDataFromMongoPr(pr, viewer, accountOptions)[1],
      );

    it("links a failed check to its http url only", () => {
      const text = contextTexts(
        createMockPr({
          checksConclusion: {
            a: {
              name: "build",
              conclusion: "failure",
              details_url: "https://ci.example.com/build",
            },
            b: { name: "lint", conclusion: "failure" },
          },
          statusesConclusion: {
            c: {
              context: "deploy",
              state: "error",
              target_url: "ftp://ci.example.com/deploy",
            },
          },
        }),
      );

      expect(text).toContain(
        "checks failed: <https://ci.example.com/build|`build`>, `lint`, `deploy`",
      );
    });

    it("drops the links rather than cutting the line inside one", () => {
      const text = contextTexts(
        createMockPr({
          checksConclusion: Object.fromEntries(
            ["a", "b", "c"].map((id) => [
              id,
              {
                name: `check ${id}`,
                conclusion: "failure" as const,
                details_url: `https://ci.example.com/${"x".repeat(1000)}`,
              },
            ]),
          ),
        }),
      );

      expect(text).toContain("checks failed: `check a`, `check b`, `check c`");
      expect(text).not.toContain("ci.example.com");
    });
  });

  describe("action links", () => {
    const bob = { id: 10, login: "bob", type: "User" };
    const carol = { id: 12, login: "carol", type: "User" };
    const team = { id: 100, name: "core", slug: "core" };
    const noReviews = {
      approved: [],
      changesRequested: [],
      reviewRequested: [],
      teamReviewRequested: [],
      dismissed: [],
      commented: [],
    };
    const createReviews = (
      reviews: Partial<ReviewflowPr["reviews"]>,
    ): ReviewflowPr["reviews"] => ({ ...noReviews, ...reviews });

    const titleOf = (
      overrides: Partial<ReviewflowPr>,
      {
        teamIds = [],
        showStartReview = false,
      }: { teamIds?: number[]; showStartReview?: boolean } = {},
    ): string => {
      const [section] = createBlocksForDataFromMongoPr(
        createMockPr(overrides),
        { ...viewer, teamIds },
        accountOptions,
        { showStartReview },
      );
      if (section?.type !== "section") throw new Error("expected section");
      return section.text!.text;
    };

    const approved = createReviews({ approved: [carol] });

    it("offers to merge to the author and assignees once ready", () => {
      expect(titleOf({ reviews: approved })).toContain("/merge?prId=1|Merge>");
      expect(
        titleOf({ reviews: approved, assignees: [], creator: bob }),
      ).toContain("|Merge>");
    });

    it("does not offer to merge to others, nor before it is ready", () => {
      expect(titleOf({ reviews: approved, assignees: [] })).not.toContain(
        "|Merge>",
      );
      expect(titleOf({})).not.toContain("|Merge>");
      expect(
        titleOf({ reviews: approved, labels: [{ id: 1, name: "automerge" }] }),
      ).not.toContain("|Merge>");
    });

    const askAgain = (
      reviewer: typeof carol,
      pushedAt: string,
    ): Partial<ReviewflowPr> => ({
      reviews: createReviews({
        changesRequested: [reviewer],
        reviewed: [{ ...reviewer, endedAt: new Date("2026-01-02") }],
      }),
      lastPushes: [{ userId: 11, at: new Date(pushedAt) }],
    });

    it("offers to re-request a review once commits were pushed", () => {
      expect(titleOf(askAgain(carol, "2026-01-03"))).toContain(
        "/request-review?prId=1|Re-request review>",
      );
    });

    it("does not offer to re-request without a push, a person or ownership", () => {
      for (const overrides of [
        askAgain(carol, "2026-01-01"),
        askAgain({ ...carol, type: "Bot" }, "2026-01-03"),
        askAgain(bob, "2026-01-03"),
        { ...askAgain(carol, "2026-01-03"), assignees: [] },
      ]) {
        expect(titleOf(overrides)).not.toContain("Re-request review");
      }
    });

    it("does not offer to re-request from an account's bot user", () => {
      const [section] = createBlocksForDataFromMongoPr(
        createMockPr(askAgain(carol, "2026-01-03")),
        viewer,
        { ...accountOptions, botUsers: [carol] },
      );

      expect(JSON.stringify(section)).not.toContain("Re-request review");
    });

    const requestedBob = (endedAt?: Date): Partial<ReviewflowPr> => ({
      reviews: createReviews({
        reviewRequested: [bob],
        reviewed: [{ ...bob, endedAt }],
      }),
    });

    it("offers the changes to review to someone who decided before", () => {
      const title = titleOf(requestedBob(new Date("2026-01-02")), {
        showStartReview: true,
      });

      expect(title).toContain(
        "/pr/org/repo/1?tab=review&scope=since|Review changes>",
      );
      expect(title).not.toContain("Start the review");
      expect(
        titleOf(
          {
            reviews: createReviews({
              teamReviewRequested: [team],
              reviewed: [{ ...bob, endedAt: new Date("2026-01-02") }],
            }),
          },
          { teamIds: [team.id] },
        ),
      ).toContain("|Review changes>");
    });

    it("keeps the review to start for someone who only commented", () => {
      const title = titleOf(requestedBob(), { showStartReview: true });

      expect(title).toContain("|Start the review>");
      expect(title).not.toContain("Review changes");
    });

    it("does not offer the changes to someone not asked", () => {
      expect(
        titleOf({
          reviews: createReviews({
            reviewed: [{ ...bob, endedAt: new Date("2026-01-02") }],
          }),
        }),
      ).not.toContain("Review changes");
    });

    it("offers to decline to someone asked by name", () => {
      expect(titleOf(requestedBob(), { teamIds: [team.id] })).toContain(
        "/decline-review?prId=1|Decline>",
      );
    });

    it("does not offer to decline a request of a team, or a draft's", () => {
      const throughTeam = createReviews({
        reviewRequested: [bob],
        teamReviewRequested: [team],
      });

      expect(
        titleOf({ reviews: throughTeam }, { teamIds: [team.id] }),
      ).not.toContain("Decline");
      expect(
        titleOf(
          { reviews: createReviews({ teamReviewRequested: [team] }) },
          { teamIds: [team.id] },
        ),
      ).not.toContain("Decline");
      expect(titleOf({ ...requestedBob(), isDraft: true })).not.toContain(
        "Decline",
      );
      expect(titleOf({})).not.toContain("Decline");
    });

    it("drops the actions rather than going over slack's text limit", () => {
      const title = titleOf({ reviews: approved, title: "<".repeat(720) });

      expect(title.length).toBeLessThanOrEqual(3000);
      expect(title).not.toContain("|Merge>");
    });
  });
});
