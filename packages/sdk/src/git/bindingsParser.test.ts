import { describe, expect, it } from "vitest";
import { createBindingsParser } from "./bindingsParser.ts";
import { summarizeModule } from "./moduleBindings.ts";

const files = [
  {
    path: "src/a.ts",
    source:
      'import { b } from "./b";\nexport const a = b;\nexport * from "./c";\n',
  },
  { path: "src/d.tsx", source: "export default function D() {}\n" },
];

describe("createBindingsParser", () => {
  it("summarizes in a worker as on the calling thread, in order", async () => {
    const parser = createBindingsParser();
    try {
      expect(await parser.summarize(files)).toEqual(
        files.map(({ path, source }) => summarizeModule(path, source)),
      );
      expect(await parser.summarize([files[1]!])).toEqual([
        summarizeModule(files[1]!.path, files[1]!.source),
      ]);
    } finally {
      await parser.close();
    }
  });

  it("rejects the batch being parsed with the abort reason", async () => {
    const controller = new AbortController();
    const parser = createBindingsParser(controller.signal);
    const large = Array.from({ length: 2000 }, (_, index) => ({
      path: `src/f${String(index)}.ts`,
      source: "export const x = 1;\n".repeat(200),
    }));
    const reason = new Error("request closed");
    const summarizing = parser.summarize(large);
    controller.abort(reason);
    await expect(summarizing).rejects.toBe(reason);
    await expect(parser.summarize(files)).rejects.toBe(reason);
    await parser.close();
  });
});
