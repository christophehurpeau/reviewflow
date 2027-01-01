import { describe, expect, test } from "vitest";
import type {
  InstalledApp,
  UpdateEvent,
  UpdateNotice,
  UpdatePolicy,
  UpdateState,
} from "./updateState.ts";
import {
  initialUpdateState,
  latestMacDownloadUrl,
  macDownloadUrl,
  offeredUpdate,
  updatePolicyOf,
  updateTransition,
} from "./updateState.ts";

const automatic: UpdatePolicy = { downloads: true, installsOnQuit: true };
const manual: UpdatePolicy = { downloads: false, installsOnQuit: false };

interface Run {
  state: UpdateState;
  notices: UpdateNotice[];
  checks: number;
}

const run = (policy: UpdatePolicy, events: UpdateEvent[]): Run => {
  const notices: UpdateNotice[] = [];
  let state = initialUpdateState;
  let checks = 0;
  for (const event of events) {
    const next = updateTransition(policy, state, event);
    ({ state } = next);
    if (next.notice) notices.push(next.notice);
    if (next.startsCheck) checks += 1;
  }
  return { state, notices, checks };
};

const check: UpdateEvent = { type: "check", isAsked: false };
const ask: UpdateEvent = { type: "check", isAsked: true };
const found: UpdateEvent = { type: "found", version: "9.0.0" };
const downloaded: UpdateEvent = { type: "downloaded", version: "9.0.0" };
const failed: UpdateEvent = { type: "failed", message: "offline" };

describe("updatePolicyOf", () => {
  const installed: InstalledApp = {
    isPackaged: true,
    platform: "linux",
    isMacSigned: false,
    isAppImage: false,
    packageType: null,
  };

  test.each<[string, Partial<InstalledApp>, UpdatePolicy | null]>([
    ["Windows", { platform: "win32" }, automatic],
    ["signed macOS", { platform: "darwin", isMacSigned: true }, automatic],
    ["unsigned macOS", { platform: "darwin" }, manual],
    ["an AppImage", { isAppImage: true }, automatic],
    [
      "a deb",
      { packageType: "deb" },
      { downloads: true, installsOnQuit: false },
    ],
    [
      "a deb started from an AppImage",
      { packageType: "deb", isAppImage: true },
      { downloads: true, installsOnQuit: false },
    ],
    [
      "another package started from an AppImage",
      { packageType: "rpm", isAppImage: true },
      null,
    ],
    ["another Linux package", {}, null],
    ["another system", { platform: "freebsd" }, null],
    ["development", { platform: "win32", isPackaged: false }, null],
    [
      "development on macOS",
      { platform: "darwin", isMacSigned: true, isPackaged: false },
      null,
    ],
  ])("of %s", (_name, app, expected) => {
    expect(updatePolicyOf({ ...installed, ...app })).toEqual(expected);
  });
});

describe("an app which downloads its updates", () => {
  test("offers one once downloaded, without a word", () => {
    const downloading = run(automatic, [check, found]);
    expect(offeredUpdate(downloading.state)).toBeNull();
    const ready = run(automatic, [check, found, downloaded]);
    expect(offeredUpdate(ready.state)).toEqual({
      kind: "ready",
      version: "9.0.0",
    });
    expect(ready.notices).toEqual([]);
  });

  test("no longer checks once one is ready or being downloaded", () => {
    expect(run(automatic, [check, found, check]).checks).toBe(1);
    const ready = run(automatic, [check, found, downloaded, check, check]);
    expect(ready.checks).toBe(1);
    expect(ready.state.status).toBe("ready");
  });

  test("answers a check asked at any time", () => {
    expect(run(automatic, [ask, found]).notices).toEqual([
      { type: "downloading", version: "9.0.0" },
    ]);
    expect(run(automatic, [check, found, ask]).notices).toEqual([
      { type: "downloading", version: "9.0.0" },
    ]);
    expect(run(automatic, [check, found, downloaded, ask]).notices).toEqual([
      { type: "ready", version: "9.0.0" },
    ]);
  });

  test("checks again after a failed download, which offers nothing", () => {
    const { state, checks, notices } = run(automatic, [
      check,
      found,
      failed,
      check,
    ]);
    expect(offeredUpdate(state)).toBeNull();
    expect(checks).toBe(2);
    expect(notices).toEqual([]);
  });

  test("keeps the one ready when its installation fails", () => {
    const { state } = run(automatic, [check, found, downloaded, failed]);
    expect(offeredUpdate(state)).toEqual({ kind: "ready", version: "9.0.0" });
  });
});

describe("unsigned macOS", () => {
  test("offers the download, and says it when asked", () => {
    const { state, notices } = run(manual, [ask, found]);
    expect(offeredUpdate(state)).toEqual({
      kind: "download",
      version: "9.0.0",
    });
    expect(notices).toEqual([{ type: "available", version: "9.0.0" }]);
  });

  test("keeps offering it while it checks again, and when that fails", () => {
    const expected = { kind: "download", version: "9.0.0" };
    const checking = run(manual, [check, found, check]);
    expect(offeredUpdate(checking.state)).toEqual(expected);
    expect(checking.checks).toBe(2);
    expect(
      offeredUpdate(run(manual, [check, found, check, failed]).state),
    ).toEqual(expected);
  });

  test("finds the same one twice, then a newer one", () => {
    const twice = run(manual, [check, found, check, found]);
    expect(twice.state).toEqual(run(manual, [check, found]).state);
    const newer = run(manual, [
      check,
      found,
      check,
      { type: "found", version: "9.1.0" },
    ]);
    expect(offeredUpdate(newer.state)?.version).toBe("9.1.0");
  });

  test("no longer offers one which was withdrawn", () => {
    const { state } = run(manual, [check, found, check, { type: "notFound" }]);
    expect(offeredUpdate(state)).toBeNull();
  });
});

describe("a check", () => {
  test("fails silently in the background", () => {
    const { state, notices } = run(automatic, [check, failed]);
    expect(notices).toEqual([]);
    expect(state).toEqual(initialUpdateState);
  });

  test("shows its failure when asked, once", () => {
    const { notices } = run(automatic, [ask, failed, check, failed]);
    expect(notices).toEqual([{ type: "failed", message: "offline" }]);
  });

  test("answers when asked during one of the background", () => {
    const { checks, notices } = run(automatic, [
      check,
      ask,
      { type: "notFound" },
    ]);
    expect(checks).toBe(1);
    expect(notices).toEqual([{ type: "upToDate" }]);
  });
});

test("latestMacDownloadUrl is a file of the releases of the repository", () => {
  expect(latestMacDownloadUrl("arm64")).toBe(
    "https://github.com/christophehurpeau/reviewflow/releases/download/desktop/reviewflow-mac-arm64.dmg",
  );
});

describe("macDownloadUrl", () => {
  test("is a file of the releases of the repository", () => {
    expect(macDownloadUrl("9.0.0", "arm64")).toBe(
      "https://github.com/christophehurpeau/reviewflow/releases/download/v9.0.0/reviewflow-9.0.0-mac-arm64.dmg",
    );
  });

  test.each(["", "9", "9.0.0/../../evil", "9.0.0-rc.1", "https://evil.test"])(
    "refuses %j",
    (version) => {
      expect(() => macDownloadUrl(version, "x64")).toThrow("Not a version");
    },
  );
});
