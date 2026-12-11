import { describe, expect, test } from "vitest";
import {
  checkIfSameCoAuthors,
  findCommitCoAuthors,
  formatCoAuthorTrailers,
} from "./commitCoAuthors.ts";

const prAuthor = { id: 1, login: "author", type: "User" };
const pair = { id: 2, login: "pair", type: "User" };
const bot = { id: 3, login: "renovate[bot]", type: "Bot" };

interface CommitFixture {
  author: typeof prAuthor | null;
  name: string;
  email: string;
  parents?: number;
}

const createCommits = (fixtures: CommitFixture[]) =>
  fixtures.map(({ author, name, email, parents = 1 }) => ({
    author,
    parents: Array.from({ length: parents }, () => ({ sha: "sha" })),
    commit: { author: { name, email }, message: "feat: change" },
  })) as unknown as Parameters<typeof findCommitCoAuthors>[0]["commits"];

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
