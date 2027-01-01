import { describe, expect, test, vi } from "vitest";
import { decideBuild } from "./decideBuild.ts";

describe("decideBuild", () => {
  const options = {
    version: "8.10.0",
    publishedVersion: "8.9.0",
    force: false,
    readCommitSubjects: () => ["feat(app): commit some files (#1410)"],
  };

  test("builds a version whose commits touch the app", () => {
    const readCommitSubjects = vi.fn(options.readCommitSubjects);
    expect(decideBuild({ ...options, readCommitSubjects }).build).toBe(true);
    expect(readCommitSubjects).toHaveBeenCalledWith("8.9.0");
  });

  test("builds nothing when only the release commits touch it", () => {
    const readCommitSubjects = () => [
      "chore: release 8.10.0 [skip ci]",
      "chore: release 8.9.1 [skip ci]",
    ];
    expect(decideBuild({ ...options, readCommitSubjects }).build).toBe(false);
    expect(
      decideBuild({ ...options, readCommitSubjects, force: true }).build,
    ).toBe(true);
  });

  test("builds the first version", () => {
    expect(decideBuild({ ...options, publishedVersion: null }).build).toBe(
      true,
    );
  });

  test("builds a published version again only when forced", () => {
    const published = { ...options, publishedVersion: "8.10.0" };
    expect(decideBuild(published).build).toBe(false);
    expect(decideBuild({ ...published, force: true }).build).toBe(true);
  });

  test("refuses an older version, even forced", () => {
    const older = { ...options, publishedVersion: "8.11.0", force: true };
    expect(() => decideBuild(older)).toThrow("8.10.0 is older than 8.11.0");
  });
});
