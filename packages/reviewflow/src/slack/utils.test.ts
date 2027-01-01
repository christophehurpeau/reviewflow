import { describe, expect, it } from "vitest";
import {
  createInlineCode,
  createInlineCodeLink,
  escapeText,
  slackifyUntrustedMarkdown,
} from "./utils.ts";

describe("escapeText", () => {
  it("escapes the characters of Slack control sequences", () => {
    expect(escapeText("<!here> <https://evil.example|Start> & co")).toBe(
      "&lt;!here&gt; &lt;https://evil.example|Start&gt; &amp; co",
    );
  });
});

describe("createInlineCode", () => {
  it("keeps a backtick or a control sequence from leaving the code span", () => {
    expect(createInlineCode("x` <https://evil.example|Fix CI> `y")).toBe(
      "`x' &lt;https://evil.example|Fix CI&gt; 'y`",
    );
  });
});

describe("createInlineCodeLink", () => {
  it("links the code span to an http url", () => {
    expect(
      createInlineCodeLink("https://ci.example/run?a=1&b=2", "build"),
    ).toBe("<https://ci.example/run?a=1&amp;b=2|`build`>");
    expect(createInlineCodeLink("http://ci.example/run", "a <b>")).toBe(
      "<http://ci.example/run|`a &lt;b&gt;`>",
    );
  });

  it.each([
    ["no url", undefined],
    ["a null url", null],
    ["an empty url", ""],
    ["a relative url", "/runs/1"],
    ["a data url", "data:text/html,hi"],
    ["a special mention", "!here"],
    ["a user mention", "@U123"],
    ["a slack url", "slack://channel?id=C1"],
    ["a control sequence as host", "https://<!here>"],
  ])("keeps the code span alone with %s", (_name, url) => {
    expect(createInlineCodeLink(url, "build")).toBe("`build`");
  });

  it.each([
    "https://ci.example/a><!here>",
    "https://ci.example/?a=><!here|x>",
    "https://ci.example/#><!channel>",
    "https://<!here>@ci.example/",
    "https://ci.example/a|Fix CI",
    "https://ci.example/&gt;<!here>",
    "https://ci.example/\n<!here>",
  ])("opens no other control sequence from %j", (url) => {
    expect(createInlineCodeLink(url, "build")).toMatch(
      /^<https:\/\/[^\s<>|]+\|`build`>$/,
    );
  });
});

describe("slackifyUntrustedMarkdown", () => {
  it.each([
    ["a special mention", "<!here> look", "&lt;!here&gt; look\n"],
    ["a user mention", "<@U123> look", "&lt;@U123&gt; look\n"],
    [
      "a masked link",
      "<https://evil.example|Start the review>",
      "&lt;https://evil.example|Start the review&gt;\n",
    ],
    ["a mention in code", "`<!channel>`", "`&lt;!channel>`\n"],
    [
      "a mention in a link label",
      "[<@U123>](https://e.com)",
      "<https://e.com|&lt;@U123&gt;>\n",
    ],
  ])("keeps %s as text", (_name, markdown, expected) => {
    expect(slackifyUntrustedMarkdown(markdown)).toBe(expected);
  });

  it.each([
    ["a raw `<`", "[x](https://e/%41><!here>)"],
    ["an entity", "[x](https://e/%41>&lt;!here>)"],
    ["a numeric reference", "[x](https://e/%41>&#x3C;!here>)"],
    ["a definition", "[x][a]\n\n[a]: https://e/a>&#60;!here>"],
    ["an image", "![x](https://e/%41>&nvlt;!here>)"],
  ])("opens no control sequence from %s in a link url", (_name, markdown) => {
    expect(slackifyUntrustedMarkdown(markdown)).not.toMatch(/<(?!https:)/);
  });

  it("still converts markdown", () => {
    expect(
      slackifyUntrustedMarkdown(
        "**bold** [link](https://example.com)\n\n> quote",
      ),
    ).toBe("​*bold*​ <https://example.com|link>\n\n> quote\n");
  });
});
