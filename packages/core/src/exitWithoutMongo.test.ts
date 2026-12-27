import { afterEach, describe, expect, it, vi } from "vitest";
import { exitWithoutMongo } from "./exitWithoutMongo.ts";
import type { MongoStores } from "./mongo.ts";

const storesWith = (connected: Promise<unknown>) =>
  ({
    connection: { getConnection: () => connected },
  }) as unknown as MongoStores;

describe("exitWithoutMongo", () => {
  const exit = vi
    .spyOn(process, "exit")
    .mockImplementation((() => undefined) as unknown as typeof process.exit);

  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

  afterEach(() => {
    exit.mockClear();
    consoleError.mockClear();
  });

  it("exits with a failure when mongo cannot be reached", async () => {
    const error = new Error("refused");

    await exitWithoutMongo(storesWith(Promise.reject(error)));

    expect(consoleError).toHaveBeenCalledWith(expect.any(String), error);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("goes on once connected", async () => {
    await exitWithoutMongo(storesWith(Promise.resolve({})));

    expect(exit).not.toHaveBeenCalled();
  });
});
