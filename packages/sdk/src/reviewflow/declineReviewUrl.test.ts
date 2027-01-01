import { expect, it } from "vitest";
import { declineReviewUrl } from "./declineReviewUrl.ts";

it("names the pull request by its id, encoded", () => {
  expect(declineReviewUrl("https://rf.example", "a&b")).toBe(
    "https://rf.example/decline-review?prId=a%26b",
  );
});
