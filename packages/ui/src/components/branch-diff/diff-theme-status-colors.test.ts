import { describe, expect, it } from "vitest";
import { readDiffThemeStatusColors } from "./diff-theme-status-colors.ts";

describe("readDiffThemeStatusColors", () => {
  it("gives an untracked file the color the theme has for it", async () => {
    const { added, untracked } = await readDiffThemeStatusColors(
      "springbok",
      "light",
    );

    expect({ added, untracked }).toEqual({
      added: "#2AB72E",
      untracked: "#0C8310",
    });
  });

  it("gives an untracked file the color of an added one when the theme has none", async () => {
    const { added, untracked } = await readDiffThemeStatusColors(
      "github",
      "light",
    );

    expect(added).toBeDefined();
    expect(untracked).toBe(added);
  });
});
