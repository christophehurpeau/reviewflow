import { describe, expect, it, vi } from "vitest";
import { readGitHubDiff } from "./readGitHubDiff.ts";
import type { GitHubTransport } from "./transport.ts";

const head = "a".repeat(40);
const base = "b".repeat(40);
const ref = { ownerRepo: "christophehurpeau/app", number: 12 };

const patch = [
  "diff --git a/src/app.ts b/src/app.ts",
  "--- a/src/app.ts",
  "+++ b/src/app.ts",
  "@@ -1 +1 @@",
  "-old",
  "+new",
  "",
].join("\n");

const createTransport = () => {
  const text = vi.fn<GitHubTransport["text"]>().mockResolvedValue(patch);
  const transport: GitHubTransport = { text, graphql: vi.fn(), rest: vi.fn() };
  return { text, transport };
};

describe("readGitHubDiff", () => {
  it("reads the range from GitHub, with no fallback to explain", async () => {
    const { text, transport } = createTransport();

    const diff = await readGitHubDiff({ transport, ref, head, base });

    expect(diff).toEqual({
      source: "github",
      fallbackReason: null,
      whitespace: "show",
      patch,
      sides: null,
      omitted: [],
      groups: [{ name: "src", paths: ["src/app.ts"] }],
    });
    expect(text).toHaveBeenCalledExactlyOnceWith({
      path: `repos/christophehurpeau/app/compare/${base}...${head}`,
      accept: "application/vnd.github.diff",
    });
  });

  it("asks nothing for a range that is not two shas", async () => {
    const { text, transport } = createTransport();

    await expect(
      readGitHubDiff({ transport, ref, head: "main", base }),
    ).rejects.toThrow("head and base must be commit shas");
    expect(text).not.toHaveBeenCalled();
  });
});
