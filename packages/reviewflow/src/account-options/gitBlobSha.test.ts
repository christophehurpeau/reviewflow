import { describe, expect, it } from "vitest";
import { computeGitBlobSha } from "./gitBlobSha.ts";

// expected values from `git hash-object --stdin`
describe("computeGitBlobSha", () => {
  it("gives git's blob sha", () => {
    expect(computeGitBlobSha("hello\n")).toBe(
      "ce013625030ba8dba906f756967f9e9ca394464a",
    );
  });

  it("counts the length in bytes, not in characters", () => {
    expect(computeGitBlobSha("é\n")).toBe(
      "c6003325155f475bd7c87731607525dce73be9cf",
    );
  });
});
