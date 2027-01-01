import { expect, test } from "vitest";
import type { Command } from "./commandQueue.ts";
import { createCommandQueue } from "./commandQueue.ts";

const setUp = () => {
  const delivered: Command[] = [];
  const queue = createCommandQueue((command) => {
    delivered.push(command);
  });
  return { queue, delivered };
};

test("delivers at once to a page which listens", () => {
  const { queue, delivered } = setUp();
  queue.setListening(true);
  queue.send("settings");
  queue.send("openPullRequest");
  expect(delivered).toEqual(["settings", "openPullRequest"]);
});

test("keeps the last command until the page listens, and delivers it once", () => {
  const { queue, delivered } = setUp();
  queue.send("settings");
  queue.send("openPullRequest");
  expect(delivered).toEqual([]);
  queue.setListening(true);
  queue.setListening(true);
  expect(delivered).toEqual(["openPullRequest"]);
});

test("waits again while the page is loaded anew", () => {
  const { queue, delivered } = setUp();
  queue.setListening(true);
  queue.setListening(false);
  queue.send("settings");
  expect(delivered).toEqual([]);
  queue.setListening(true);
  expect(delivered).toEqual(["settings"]);
});
