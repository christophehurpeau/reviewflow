import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import {
  cloneWithGh,
  killProcessTree,
  planClone,
  stopRunningClones,
} from "./clone.ts";

let root: string;
let dev: string;
let work: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "reviewflow-app-clone-"));
  dev = join(root, "dev");
  work = join(root, "work");
  mkdirSync(join(dev, "taken"), { recursive: true });
  mkdirSync(work);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("planClone", () => {
  test("clones directly under the chosen configured folder", () => {
    expect(
      planClone({
        repoPaths: [dev, work],
        ownerRepo: "christophehurpeau/widgets",
        folder: work,
      }),
    ).toEqual({
      ownerRepo: "christophehurpeau/widgets",
      target: join(work, "widgets"),
    });
  });

  test("matches the folder however its trailing slash is written", () => {
    expect(
      planClone({
        repoPaths: [`${dev}/`],
        ownerRepo: "christophehurpeau/.github",
        folder: dev,
      }),
    ).toEqual({
      ownerRepo: "christophehurpeau/.github",
      target: join(dev, ".github"),
    });
  });

  test("refuses a folder that is not one of repoPaths", () => {
    expect(
      planClone({
        repoPaths: [dev],
        ownerRepo: "christophehurpeau/widgets",
        folder: work,
      }),
    ).toEqual({
      refused: `folder must be one of the repositories folders: ${dev}`,
    });
    expect(
      planClone({
        repoPaths: [],
        ownerRepo: "christophehurpeau/widgets",
        folder: dev,
      }),
    ).toEqual({
      refused:
        "folder must be one of the repositories folders: no repositories folder",
    });
  });

  test.each([
    "christophehurpeau",
    "christophehurpeau/../etc",
    "christophehurpeau/..",
    "christophehurpeau/.",
    "../christophehurpeau/w",
    42,
  ])("refuses %s as a repository name", (ownerRepo) => {
    expect(planClone({ repoPaths: [dev], ownerRepo, folder: dev })).toEqual({
      refused: "ownerRepo must be owner/repo",
    });
  });

  test("refuses a target that already exists, and a folder that does not", () => {
    expect(
      planClone({
        repoPaths: [dev],
        ownerRepo: "christophehurpeau/taken",
        folder: dev,
      }),
    ).toEqual({
      refused: `${join(dev, "taken")} already exists: move it, or clone into another folder`,
    });
    const missing = join(root, "unmounted");
    expect(
      planClone({
        repoPaths: [missing],
        ownerRepo: "christophehurpeau/widgets",
        folder: missing,
      }),
    ).toEqual({ refused: `${missing} does not exist or is not a directory` });
  });
});

describe("killProcessTree", () => {
  test("ends the tree with taskkill on Windows", () => {
    const run = vi.fn(() => ({ on: vi.fn() }));
    const signal = vi.fn();

    killProcessTree(12, "win32", run as never, signal);

    expect(run).toHaveBeenCalledWith("taskkill", ["/pid", "12", "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    expect(signal).not.toHaveBeenCalled();
  });

  test("signals the process group elsewhere", () => {
    const run = vi.fn();
    const signal = vi.fn();

    killProcessTree(12, "darwin", run as never, signal);

    expect(signal).toHaveBeenCalledWith(-12, "SIGTERM");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("stopRunningClones", () => {
  test("stops a clone still running, which fails saying why", async () => {
    const plan = { ownerRepo: "christophehurpeau/widgets", target: "unused" };
    const cloning = cloneWithGh(plan, () =>
      spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
        detached: process.platform !== "win32",
        stdio: ["ignore", "ignore", "pipe"],
      }),
    );
    const failed = expect(cloning).rejects.toThrow(
      "gh repo clone christophehurpeau/widgets failed: stopped, the app closing",
    );

    await stopRunningClones();
    await failed;
  });
});
