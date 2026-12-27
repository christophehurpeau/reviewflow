import { describe, expect, it, vi } from "vitest";
import { createReadableRepositories } from "./readableRepositories.ts";

const ada = { id: 1, accessToken: "ada-token" };
const bob = { id: 2, accessToken: "bob-token" };
const repository = (id: number) => ({
  id,
  owner: "reviewflow",
  name: `repo-${id}`,
});

const createHarness = (readable: number[]) => {
  let time = 0;
  const askGithub = vi.fn((accessToken: string, query: string) =>
    Promise.resolve(
      Object.fromEntries(
        [...query.matchAll(/r(\d+): repository/g)].map(([, id]) => [
          `r${id}`,
          readable.includes(Number(id)) ? { databaseId: Number(id) } : null,
        ]),
      ),
    ),
  );
  return {
    askGithub,
    pass: (minutes: number) => {
      time += minutes * 60 * 1000;
    },
    readIds: createReadableRepositories({ askGithub, now: () => time }),
  };
};

describe("createReadableRepositories", () => {
  it("keeps those github shows to the user, asked with their own token", async () => {
    const { askGithub, readIds } = createHarness([10]);

    expect(await readIds(ada, [repository(10), repository(11)])).toEqual(
      new Set([10]),
    );
    expect(askGithub).toHaveBeenCalledExactlyOnceWith(
      "ada-token",
      expect.stringContaining(
        'r11: repository(owner: "reviewflow", name: "repo-11")',
      ),
    );
  });

  it("does not take the name of a repository for the repository", async () => {
    const readIds = createReadableRepositories({
      askGithub: () => Promise.resolve({ r10: { databaseId: 99 } }),
    });

    expect(await readIds(ada, [repository(10)])).toEqual(new Set());
  });

  it("asks once for 10 minutes, each user apart", async () => {
    const { askGithub, pass, readIds } = createHarness([10]);
    await readIds(ada, [repository(10), repository(10), repository(11)]);

    pass(9);
    expect(await readIds(ada, [repository(10), repository(11)])).toEqual(
      new Set([10]),
    );
    expect(askGithub).toHaveBeenCalledTimes(1);

    await readIds(bob, [repository(10)]);
    expect(askGithub).toHaveBeenLastCalledWith("bob-token", expect.anything());

    pass(1);
    await readIds(ada, [repository(10)]);
    expect(askGithub).toHaveBeenCalledTimes(3);
  });

  it("asks for 100 repositories at once", async () => {
    const { askGithub, readIds } = createHarness([]);

    await readIds(
      ada,
      Array.from({ length: 101 }, (_, index) => repository(index + 1)),
    );

    expect(askGithub).toHaveBeenCalledTimes(2);
  });

  it("asks nothing without a repository", async () => {
    const { askGithub, readIds } = createHarness([]);

    expect(await readIds(ada, [])).toEqual(new Set());
    expect(askGithub).not.toHaveBeenCalled();
  });

  it("does not remember a failure as a refusal", async () => {
    const askGithub = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce({ r10: { databaseId: 10 } });
    const readIds = createReadableRepositories({ askGithub });

    await expect(readIds(ada, [repository(10)])).rejects.toThrow("down");
    expect(await readIds(ada, [repository(10)])).toEqual(new Set([10]));
  });
});
