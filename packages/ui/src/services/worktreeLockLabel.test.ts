import { describe, expect, it } from "vitest";
import { worktreeLockLabel } from "./worktreeLockLabel.ts";

const session = { name: "faster-tests", lockedAt: null, running: true };

describe("worktreeLockLabel", () => {
  it("says nothing without a lock", () => {
    expect(worktreeLockLabel({ lock: null })).toBeNull();
  });

  it("names the open session, and since when", () => {
    expect(worktreeLockLabel({ lock: "x", lockSession: session })).toBe(
      "Claude session faster-tests",
    );
    expect(
      worktreeLockLabel({
        lock: "x",
        lockSession: { ...session, lockedAt: "2020-03-04T10:00:00.000Z" },
      }),
    ).toMatch(/^Claude session faster-tests, since .*2020/);
  });

  it("does not call a session ended when it cannot be told", () => {
    expect(
      worktreeLockLabel({
        lock: "x",
        lockSession: { ...session, running: null },
      }),
    ).toBe("Claude session faster-tests");
    expect(
      worktreeLockLabel({
        lock: "x",
        lockSession: { ...session, running: false },
      }),
    ).toBe("locked by a Claude session that ended");
  });

  it("gives the reason of any other lock", () => {
    expect(worktreeLockLabel({ lock: "" })).toBe("protected from removal");
    expect(worktreeLockLabel({ lock: "on a disk" })).toBe(
      "protected from removal: on a disk",
    );
  });
});
