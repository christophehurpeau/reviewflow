import { expect, test } from "vitest";
import { isSameOrigin } from "./origin.ts";

test.each([
  ["app://bundle/about", "app://bundle/", true],
  ["app://other/", "app://bundle/", false],
  ["http://localhost:8081/a", "http://localhost:8081", true],
  ["http://localhost:8082/a", "http://localhost:8081", false],
  ["https://bundle/", "app://bundle/", false],
  ["", "", false],
])("isSameOrigin(%j, %j) is %s", (url, otherUrl, expected) => {
  expect(isSameOrigin(url, otherUrl)).toBe(expected);
});
