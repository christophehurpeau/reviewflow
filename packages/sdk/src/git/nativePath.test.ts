import { describe, expect, it } from "vitest";
import { toNativePath } from "./nativePath.ts";

describe("toNativePath", () => {
  it("writes git's paths as Windows does", () => {
    expect(toNativePath("C:/Users/me/dev", "win32")).toBe("C:\\Users\\me\\dev");
  });

  it("leaves a path alone elsewhere", () => {
    expect(toNativePath("/home/me/a\\b", "linux")).toBe("/home/me/a\\b");
  });
});
