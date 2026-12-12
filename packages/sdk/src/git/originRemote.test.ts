import { afterEach, describe, expect, it } from "vitest";
import { ownerRepoOfRemote, readOriginUrl } from "./originRemote.ts";
import type { GitRepoFixture } from "./test/gitRepo.ts";
import { createGitRepo } from "./test/gitRepo.ts";

describe("ownerRepoOfRemote", () => {
  it.each([
    ["git@github.com:o/r.git", "o/r"],
    ["git@github.com:o/r", "o/r"],
    ["ssh://git@github.com/o/r.git", "o/r"],
    ["https://github.com/o/r", "o/r"],
    ["https://github.com/o/r.git", "o/r"],
    ["https://user:tok@github.com/o/r.git/", "o/r"],
    ["https://www.github.com/o/r", "o/r"],
  ])("%s", (url, expected) => {
    expect(ownerRepoOfRemote(url)).toBe(expected);
  });

  it("names nothing on another host or a local path", () => {
    expect(ownerRepoOfRemote("git@gitlab.com:o/r.git")).toBeNull();
    expect(ownerRepoOfRemote("https://github.example.com/o/r")).toBeNull();
    expect(ownerRepoOfRemote("/some/path")).toBeNull();
  });
});

describe("readOriginUrl", () => {
  let repo: GitRepoFixture | undefined;
  afterEach(() => {
    repo?.remove();
    repo = undefined;
  });

  it("reads origin as git fetches it, insteadOf applied", async () => {
    repo = createGitRepo({ remote: "gh:o/r", initialCommit: false });
    repo.git(["config", "url.git@github.com:.insteadOf", "gh:"]);
    expect(await readOriginUrl(repo.path)).toEqual({
      url: "git@github.com:o/r",
    });
  });

  it("answers null without origin, and git's failure outside a checkout", async () => {
    repo = createGitRepo({ remote: null, initialCommit: false });
    expect(await readOriginUrl(repo.path)).toEqual({ url: null });
    const outside = await readOriginUrl("/");
    expect(outside).toHaveProperty("failure");
  });
});
