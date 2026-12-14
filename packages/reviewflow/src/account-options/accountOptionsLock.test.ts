import { describe, expect, it } from "vitest";
import { withAccountOptionsLock } from "./accountOptionsLock.ts";

const createGate = (): { promise: Promise<void>; open: () => void } => {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
};

describe("withAccountOptionsLock", () => {
  it("runs the writes of one account one after the other", async () => {
    const events: string[] = [];
    const gate = createGate();

    const first = withAccountOptionsLock(1, async () => {
      events.push("first start");
      await gate.promise;
      events.push("first end");
      return "first";
    });
    const second = withAccountOptionsLock(1, () => {
      events.push("second");
      return Promise.resolve("second");
    });

    await Promise.resolve();
    gate.open();

    await expect(Promise.all([first, second])).resolves.toEqual([
      "first",
      "second",
    ]);
    expect(events).toEqual(["first start", "first end", "second"]);
  });

  it("does not hold the writes of another account", async () => {
    const gate = createGate();
    const blocked = withAccountOptionsLock(1, () => gate.promise);

    await expect(
      withAccountOptionsLock(2, () => Promise.resolve("other")),
    ).resolves.toBe("other");

    gate.open();
    await blocked;
  });

  it("runs the next write after a failed one", async () => {
    const failed = withAccountOptionsLock(1, () =>
      Promise.reject(new Error("refused")),
    );
    const next = withAccountOptionsLock(1, () => Promise.resolve("next"));

    await expect(failed).rejects.toThrow("refused");
    await expect(next).resolves.toBe("next");
  });
});
