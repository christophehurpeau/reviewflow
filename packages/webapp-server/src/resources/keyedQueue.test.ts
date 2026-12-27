import { describe, expect, it } from "vitest";
import { createKeyedQueue } from "./keyedQueue.ts";

const createTasks = () => {
  const started: string[] = [];
  const finish = new Map<string, () => void>();
  const createTask = (name: string) => () => {
    started.push(name);
    return new Promise<string>((resolve) => {
      finish.set(name, () => {
        resolve(name);
      });
    });
  };
  return { started, finish, createTask };
};

const settle = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe("createKeyedQueue", () => {
  it("runs at most the given number of tasks of a key, in order", async () => {
    const { started, finish, createTask } = createTasks();
    const queue = createKeyedQueue(2);

    const results = ["a", "b", "c", "d"].map((name) =>
      queue(1, createTask(name)),
    );
    const other = queue(2, createTask("other"));
    await settle();
    expect(started).toEqual(["a", "b", "other"]);

    finish.get("b")!();
    await settle();
    expect(started).toEqual(["a", "b", "other", "c"]);

    finish.get("a")!();
    await settle();
    ["c", "d", "other"].forEach((name) => {
      finish.get(name)!();
    });
    await expect(Promise.all(results)).resolves.toEqual(["a", "b", "c", "d"]);
    await expect(other).resolves.toBe("other");
  });

  it("goes on after a failed task", async () => {
    const queue = createKeyedQueue(1);

    const failed = queue(1, () => Promise.reject(new Error("failed")));
    const next = queue(1, () => Promise.resolve("next"));

    await expect(failed).rejects.toThrow("failed");
    await expect(next).resolves.toBe("next");
  });
});
