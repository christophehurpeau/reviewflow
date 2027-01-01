import { expect, test } from "vitest";
import { externalUrl } from "./externalUrl.ts";

test.each(["https://example.com/a?b#c", "mailto:someone@example.com"])(
  "opens %s",
  (url) => {
    expect(externalUrl(url)).toBe(url);
  },
);

test.each([
  "file:///Applications/Calculator.app",
  "ms-settings:display",
  "smb://server/share",
  "not a url",
])("does not open %s", (url) => {
  expect(externalUrl(url)).toBeNull();
});
