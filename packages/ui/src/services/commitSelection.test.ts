import { describe, expect, it } from "vitest";
import type { DiffFileStat } from "@reviewflow/sdk";
import type { CommittableFile, PickedVersions } from "./commitSelection.ts";
import {
  committableFilesOf,
  pickAll,
  pickStateOf,
  withPick,
} from "./commitSelection.ts";

const stat = (
  path: string,
  previousPath: string | null = null,
): DiffFileStat => ({
  path,
  previousPath,
  status: previousPath === null ? "modified" : "renamed",
  additions: 1,
  deletions: 0,
});

const only = (
  file: DiffFileStat,
  fingerprints: Record<string, string>,
): CommittableFile => {
  const [committable] = committableFilesOf({ files: [file], fingerprints });
  if (committable === undefined) throw new Error("no file");
  return committable;
};

const none: PickedVersions = new Map();

describe("committableFilesOf", () => {
  it("takes both paths of a rename, and nothing while one is being written", () => {
    const renamed = stat("b.ts", "a.ts");
    expect(only(renamed, { "a.ts": "missing", "b.ts": "1" }).committed).toEqual(
      [
        { path: "a.ts", fingerprint: "missing" },
        { path: "b.ts", fingerprint: "1" },
      ],
    );
    expect(only(renamed, { "a.ts": "missing" }).committed).toBeNull();
  });

  it("offers nothing from a server that sends no version", () => {
    expect(committableFilesOf({ files: [stat("a.ts")] })).toEqual([
      { file: stat("a.ts"), committed: null },
    ]);
  });
});

describe("pickAll", () => {
  it("leaves out what is being written", () => {
    const files = committableFilesOf({
      files: [stat("a.ts"), stat("b.ts")],
      fingerprints: { "a.ts": "1" },
    });
    expect([...pickAll(files).keys()]).toEqual(["a.ts"]);
  });
});

describe("pickStateOf", () => {
  const shown = only(stat("a.ts"), { "a.ts": "1" });

  it("holds a pick while the file is the one picked", () => {
    const picked = withPick(none, shown, true);
    expect(pickStateOf(shown, none)).toBe("unpicked");
    expect(pickStateOf(shown, picked)).toBe("picked");
    expect(pickStateOf(shown, withPick(picked, shown, false))).toBe("unpicked");
  });

  it("drops it once the file is written again, until it is picked again", () => {
    const picked = withPick(none, shown, true);
    const rewritten = only(stat("a.ts"), { "a.ts": "2" });
    expect(pickStateOf(rewritten, picked)).toBe("changedSince");
    expect(pickStateOf(only(stat("a.ts"), {}), picked)).toBe("changedSince");
    expect(pickStateOf(rewritten, withPick(picked, rewritten, true))).toBe(
      "picked",
    );
  });
});
