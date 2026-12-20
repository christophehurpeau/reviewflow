import { describe, expect, test } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { RepoContext } from "../../../../context/repoContext.ts";
import {
  checkIfSameCoAuthors,
  findCommitCoAuthors,
  formatCoAuthorTrailers,
  getSquashCoAuthors,
} from "./commitCoAuthors.ts";

const prAuthor = { id: 1, login: "author", type: "User" };
const pair = { id: 2, login: "pair", type: "User" };
const bot = { id: 3, login: "renovate[bot]", type: "Bot" };

interface CommitFixture {
  author: typeof prAuthor | null;
  name: string;
  email: string;
  parents?: number;
  message?: string;
}

const createCommits = (fixtures: CommitFixture[]) =>
  fixtures.map(
    ({ author, name, email, parents = 1, message = "feat: change" }) => ({
      author,
      parents: Array.from({ length: parents }, () => ({ sha: "sha" })),
      commit: { author: { name, email }, message },
    }),
  ) as unknown as Parameters<typeof findCommitCoAuthors>[0]["commits"];

const checkIsHuman = (account: { type?: string }): boolean =>
  account.type !== "Bot";

describe("findCommitCoAuthors", (): void => {
  test("credits the other humans once, in commit order", (): void => {
    expect(
      findCommitCoAuthors({
        commits: createCommits([
          { author: prAuthor, name: "Author", email: "author@example.com" },
          { author: pair, name: "Pair", email: "pair@example.com" },
          { author: pair, name: "Pair", email: "PAIR@example.com" },
          { author: null, name: "Unlinked", email: "unlinked@example.com" },
        ]),
        pullRequestAuthor: prAuthor,
        checkIsHuman,
      }),
    ).toEqual([
      { name: "Pair", email: "pair@example.com" },
      { name: "Unlinked", email: "unlinked@example.com" },
    ]);
  });

  test("skips bots, merge commits and the author's own unlinked emails", (): void => {
    expect(
      findCommitCoAuthors({
        commits: createCommits([
          { author: prAuthor, name: "Author", email: "author@example.com" },
          { author: null, name: "Author", email: "Author@example.com" },
          { author: bot, name: "Renovate", email: "bot@example.com" },
          {
            author: pair,
            name: "Pair",
            email: "pair@example.com",
            parents: 2,
          },
        ]),
        pullRequestAuthor: prAuthor,
        checkIsHuman,
      }),
    ).toEqual([]);
  });
});

describe("findCommitCoAuthors with co-authored-by trailers", (): void => {
  test("carries the trailers of the commit messages over, after their commit's author", (): void => {
    expect(
      findCommitCoAuthors({
        commits: createCommits([
          {
            author: prAuthor,
            name: "Author",
            email: "author@example.com",
            message:
              "feat: change\n\nCo-authored-by: Pair <pair@example.com>\nco-authored-by: Agent <agent@example.com>",
          },
          {
            author: pair,
            name: "Pair",
            email: "pair@example.com",
            message:
              "fix: change\n\nCo-authored-by: Author <AUTHOR@example.com>",
          },
        ]),
        pullRequestAuthor: prAuthor,
        checkIsHuman,
      }),
    ).toEqual([
      { name: "Pair", email: "pair@example.com" },
      { name: "Agent", email: "agent@example.com" },
    ]);
  });
});

describe("getSquashCoAuthors", (): void => {
  const repoContext = {
    config: {},
    options: defaultAccountOptions,
  } as unknown as RepoContext;
  const createReviewflowPr = (
    approved: { id: number; login: string; type: string }[],
  ): ReviewflowPr =>
    ({
      commitCoAuthors: [{ name: "Pair", email: "pair@example.com" }],
      reviews: { approved },
    }) as unknown as ReviewflowPr;

  test("credits the commit co-authors alone on a human pull request", (): void => {
    expect(
      getSquashCoAuthors({
        repoContext,
        pullRequestAuthor: prAuthor,
        reviewflowPr: createReviewflowPr([pair]),
      }),
    ).toEqual([{ name: "Pair", email: "pair@example.com" }]);
  });

  test("credits the human approvers of a bot pull request with their noreply address", (): void => {
    expect(
      getSquashCoAuthors({
        repoContext,
        pullRequestAuthor: bot,
        reviewflowPr: createReviewflowPr([
          { id: 4, login: "reviewflow[bot]", type: "Bot" },
          { id: 5, login: "approver", type: "User" },
        ]),
      }),
    ).toEqual([
      { name: "Pair", email: "pair@example.com" },
      { name: "approver", email: "5+approver@users.noreply.github.com" },
    ]);
  });
});

describe("formatCoAuthorTrailers", (): void => {
  test("writes one github trailer per co-author", (): void => {
    expect(
      formatCoAuthorTrailers([
        { name: "Pair", email: "pair@example.com" },
        { name: "Other", email: "other@example.com" },
      ]),
    ).toBe(
      "Co-authored-by: Pair <pair@example.com>\nCo-authored-by: Other <other@example.com>",
    );
    expect(formatCoAuthorTrailers(undefined)).toBe("");
  });
});

describe("checkIfSameCoAuthors", (): void => {
  test("reads absent co-authors as none", (): void => {
    expect(checkIfSameCoAuthors(undefined, [])).toBe(true);
    expect(
      checkIfSameCoAuthors(undefined, [{ name: "a", email: "a@example.com" }]),
    ).toBe(false);
  });
});
