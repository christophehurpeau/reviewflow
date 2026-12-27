import { describe, expect, it } from "vitest";
import { isWebUrl } from "./is-web-url.ts";

describe("isWebUrl", () => {
  it("accepts http and https only", () => {
    expect(isWebUrl("https://linear.app/x/issue/ENG-1")).toBe(true);
    expect(isWebUrl("http://tickets.local/1")).toBe(true);
    for (const url of ["data:text/html,x", "vscode://x", "ENG-1", ""]) {
      expect(isWebUrl(url)).toBe(false);
    }
  });
});
