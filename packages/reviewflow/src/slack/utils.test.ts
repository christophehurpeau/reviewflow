import { describe, expect, it } from "vitest";
import { escapeText, slackifyUntrustedMarkdown } from "./utils.ts";

describe("escapeText", () => {
  it("escapes the characters of Slack control sequences", () => {
    expect(escapeText("<!here> <https://evil.example|Start> & co")).toBe(
      "&lt;!here&gt; &lt;https://evil.example|Start&gt; &amp; co",
    );
  });
});

describe("slackifyUntrustedMarkdown", () => {
  it.each([
    ["a special mention", "<!here> look", "&lt;!here&gt; look\n"],
    ["a user mention", "<@U123> look", "&lt;@U123> look\n"],
    [
      "a masked link",
      "<https://evil.example|Start the review>",
      "&lt;https://evil.example|Start the review&gt;\n",
    ],
    ["a mention in code", "`<!channel>`", "`&lt;!channel>`\n"],
    [
      "a mention in a link label",
      "[<@U123>](https://e.com)",
      "<https://e.com|&lt;@U123>>\n",
    ],
  ])("keeps %s as text", (_name, markdown, expected) => {
    expect(slackifyUntrustedMarkdown(markdown)).toBe(expected);
  });

  it("still converts markdown", () => {
    expect(
      slackifyUntrustedMarkdown(
        "**bold** [link](https://example.com)\n\n> quote",
      ),
    ).toBe("​*bold*​ <https://example.com|link>\n\n> quote\n");
  });
});
