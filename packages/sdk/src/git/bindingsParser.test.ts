import { afterEach, describe, expect, it } from "vitest";
import type { SummaryTask } from "./analysisTasks.ts";
import type { BindingsParser } from "./bindingsParser.ts";
import { createBindingsParser } from "./bindingsParser.ts";
import { summarizeModule } from "./moduleBindings.ts";

const file = (path: string, source: string): SummaryTask => ({
  kind: "summary",
  path,
  source,
});

const files = [
  file(
    "src/a.ts",
    'import { b } from "./b";\nexport const a = b;\nexport * from "./c";\n',
  ),
  file("src/d.tsx", "export default function D() {}\n"),
];
const summaries = files.map(({ path, source }) =>
  summarizeModule(path, source),
);

const nested = file("src/nested.ts", `x = ${"(".repeat(200_000)}`);

let parser: BindingsParser | undefined;

afterEach(async () => {
  await parser?.close();
  parser = undefined;
});

const inAMinute = (): number => Date.now() + 60_000;

describe("createBindingsParser", () => {
  it("summarizes in a process as on the calling thread, in order", async () => {
    parser = createBindingsParser();

    expect(await parser.run(files, inAMinute())).toEqual(summaries);
    expect(await parser.run([files[1]!], inAMinute())).toEqual([summaries[1]]);
    expect(await parser.run([], inAMinute())).toEqual([]);
  });

  it("loses only the file the native parser crashes on", async () => {
    parser = createBindingsParser();

    expect(
      await parser.run([files[0]!, nested, files[1]!], inAMinute()),
    ).toEqual([summaries[0], null, summaries[1]]);
    expect(await parser.run([nested], inAMinute())).toEqual([null]);
    expect(await parser.run(files, inAMinute())).toEqual(summaries);
  });

  it("answers null past the deadline", async () => {
    parser = createBindingsParser();

    expect(await parser.run(files, Date.now() - 1)).toBe(null);
  });

  it("gives up on a file that takes too long", async () => {
    parser = createBindingsParser({ taskTimeoutMs: 0 });

    expect(await parser.run([files[0]!], inAMinute())).toEqual([null]);
  });

  it("rejects the files being parsed with the abort reason", async () => {
    const controller = new AbortController();
    parser = createBindingsParser({ signal: controller.signal });
    const large = Array.from({ length: 2000 }, (_, index) =>
      file(`src/f${String(index)}.ts`, "export const x = 1;\n".repeat(200)),
    );
    const reason = new Error("request closed");

    const running = parser.run(large, inAMinute());
    controller.abort(reason);
    await expect(running).rejects.toBe(reason);
    await expect(parser.run(files, inAMinute())).rejects.toBe(reason);
  });
});
