import { describe, expect, test } from "vitest";
import { parseMentions } from "./parseMentions.ts";

describe("parseMentions", () => {
  test.each([
    ["@octocat", ["octocat"]],
    ["hello @octocat, and @hub-ot.", ["octocat", "hub-ot"]],
    ["(@octocat)", ["octocat"]],
    ["@renovate[bot] rebase", ["renovate"]],
    ["me@example.com", []],
    ["`@code` @octocat", ["octocat"]],
    ["``a ` @code`` @octocat", ["octocat"]],
    ["an unclosed ` @octocat", ["octocat"]],
    ["```ts\n@Decorator\n```\n@octocat", ["octocat"]],
    ["```\n@unclosed", []],
    ["<code>@code</code> @octocat", ["octocat"]],
    ["<!-- @hidden --> @octocat", ["octocat"]],
  ])("%j mentions %j", (body, mentions) => {
    expect(parseMentions(body)).toEqual(mentions);
  });

  const size = 65_000;
  test.each([
    [
      "an unclosed fence",
      `a\n${" ".repeat(size / 3)}\`\`\`${"a".repeat(size / 3)}\n${" ".repeat(size / 3)}a`,
    ],
    ["backticks", "` ``".repeat(size / 4)],
    ["unclosed code tags", "<code".repeat(size / 5)],
    ["unclosed comments", "<!--".repeat(size / 4)],
    ["a long mention", `@a${"-".repeat(size)}`],
    ["at signs", "@".repeat(size)],
  ])("reads quickly a body of %s", (_, body) => {
    const start = performance.now();
    parseMentions(body);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
