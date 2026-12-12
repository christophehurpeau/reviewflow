import { describe, expect, it } from "vitest";
import {
  normaliseReviewflowToken,
  normaliseReviewflowUrl,
  withoutToken,
} from "./connection.ts";

describe("normaliseReviewflowUrl", () => {
  it("keeps the origin of a url copied with a path", () => {
    expect(normaliseReviewflowUrl(" https://rf.example/settings/tokens ")).toBe(
      "https://rf.example",
    );
  });

  it("accepts http to this machine only", () => {
    expect(normaliseReviewflowUrl("http://localhost:3000")).toBe(
      "http://localhost:3000",
    );
    expect(normaliseReviewflowUrl("http://127.0.0.1:3000")).toBe(
      "http://127.0.0.1:3000",
    );
    expect(() => normaliseReviewflowUrl("http://rf.example")).toThrow(
      "the token would travel in clear text to rf.example",
    );
  });

  it("refuses what is not a server address", () => {
    for (const url of ["rf.example", "ftp://rf.example", ""]) {
      expect(() => normaliseReviewflowUrl(url)).toThrow("server's address");
    }
  });
});

describe("normaliseReviewflowToken", () => {
  it("trims a personal token and refuses anything else", () => {
    expect(normaliseReviewflowToken(" rfp_abc\n")).toBe("rfp_abc");
    expect(() => normaliseReviewflowToken("ghp_abc")).toThrow(
      "a reviewflow personal token starts with rfp_",
    );
  });
});

describe("withoutToken", () => {
  it("replaces every occurrence, and leaves a message alone without a token", () => {
    expect(withoutToken("a rfp_x and rfp_x", "rfp_x")).toBe(
      "a [token] and [token]",
    );
    expect(withoutToken("nothing", "")).toBe("nothing");
  });
});
