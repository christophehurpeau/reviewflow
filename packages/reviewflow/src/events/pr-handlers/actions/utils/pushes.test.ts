import { describe, expect, test, vi } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../../context/AppContext.ts";
import { recordPush } from "./pushes.ts";
import type { StoredPush } from "./pushes.ts";

const at = new Date("2026-12-01T10:00:00Z");

const record = async (
  lastPushes: StoredPush[],
  push: StoredPush,
): Promise<StoredPush[] | undefined> => {
  const reviewflowPr = { lastPushes } as unknown as ReviewflowPr;
  await recordPush({
    appContext: {
      mongoStores: { prs: { partialUpdateOne: vi.fn() } },
    } as unknown as AppContext,
    reviewflowPr,
    push,
  });
  return reviewflowPr.lastPushes;
};

describe("recordPush", () => {
  test("keeps the last push of each account", async () => {
    const later = new Date("2026-12-01T11:00:00Z");
    expect(
      await record(
        [
          { userId: 1, at },
          { userId: 2, at },
        ],
        { userId: 1, at: later },
      ),
    ).toEqual([
      { userId: 2, at },
      { userId: 1, at: later },
    ]);
  });

  test("replaces an unknown push once its event tells who made it", async () => {
    const push = { userId: 1, at, previousSha: "abc" };
    expect(
      await record([{ userId: null, at, previousSha: "abc" }], push),
    ).toEqual([push]);
  });

  test("keeps an unknown push the event is not about", async () => {
    const unknown = { userId: null, at, previousSha: "abc" };
    const push = { userId: 1, at, previousSha: "def" };
    expect(await record([unknown], push)).toEqual([unknown, push]);
  });
});
