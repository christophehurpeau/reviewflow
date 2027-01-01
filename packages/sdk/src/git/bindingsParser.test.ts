// the shape of a process, which is an emitter
/* oxlint-disable unicorn/prefer-event-target */
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import type { AnalysisJob } from "./analysisProtocol.ts";
import type { SummaryTask } from "./analysisTasks.ts";
import type { AnalysisProcess, BindingsParser } from "./bindingsParser.ts";
import {
  createBindingsParser,
  setAnalysisProcessStarter,
} from "./bindingsParser.ts";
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

type Listener = Parameters<EventEmitter["on"]>[1];

interface FakeProcess {
  process: AnalysisProcess;
  jobs: AnalysisJob[];
  killed: () => boolean;
}

/** `onJob` plays the process: it answers, crashes or stays silent */
const fakeProcess = (
  onJob: (job: AnalysisJob, emitter: EventEmitter) => void,
): FakeProcess => {
  const emitter = new EventEmitter();
  const jobs: AnalysisJob[] = [];
  let running = true;
  let killed = false;
  emitter.on("exit", () => {
    running = false;
  });
  queueMicrotask(() => emitter.emit("message", { ready: true }));
  return {
    jobs,
    killed: () => killed,
    process: {
      isRunning: () => running,
      send: (job) => {
        jobs.push(job);
        queueMicrotask(() => {
          onJob(job, emitter);
        });
      },
      kill: () => {
        killed = true;
        queueMicrotask(() => emitter.emit("exit", null));
      },
      on: (event: string, listener: Listener) => emitter.on(event, listener),
      off: (event: string, listener: Listener) => emitter.off(event, listener),
    },
  };
};

const useFakeProcesses = (
  onJob: Parameters<typeof fakeProcess>[0],
): FakeProcess[] => {
  const started: FakeProcess[] = [];
  setAnalysisProcessStarter(() => {
    const fake = fakeProcess(onJob);
    started.push(fake);
    return fake.process;
  });
  return started;
};

const answerAll = (job: AnalysisJob, emitter: EventEmitter): void => {
  for (const task of job.tasks) emitter.emit("message", { result: task.path });
};

describe("setAnalysisProcessStarter", () => {
  // last in the file: nothing puts the forking starter back
  it("parses in the process the starter gives, and kills it on close", async () => {
    const started = useFakeProcesses(answerAll);
    parser = createBindingsParser();

    expect(await parser.run(files, inAMinute())).toEqual([
      "src/a.ts",
      "src/d.tsx",
    ]);
    await parser.close();

    expect(started).toHaveLength(1);
    expect(started[0]!.killed()).toBe(true);
  });

  it("starts another process after a crash, losing the file it crashes on", async () => {
    const started = useFakeProcesses((job, emitter) => {
      for (const task of job.tasks) {
        if (task.path === "src/a.ts") {
          emitter.emit("exit", 1);
          return;
        }
        emitter.emit("message", { result: task.path });
      }
    });
    parser = createBindingsParser();

    expect(await parser.run(files, inAMinute())).toEqual([null, "src/d.tsx"]);
    expect(started).toHaveLength(3);
  });

  it("kills a process that takes too long", async () => {
    const started = useFakeProcesses(() => {});
    parser = createBindingsParser({ taskTimeoutMs: 10 });

    expect(await parser.run([files[0]!], inAMinute())).toEqual([null]);
    expect(started.every((fake) => fake.killed())).toBe(true);
  });

  it("kills the process on abort", async () => {
    const controller = new AbortController();
    const started = useFakeProcesses(() => {
      controller.abort(new Error("server closing"));
    });
    parser = createBindingsParser({ signal: controller.signal });

    await expect(parser.run(files, inAMinute())).rejects.toThrow(
      "server closing",
    );
    expect(started[0]!.killed()).toBe(true);
  });
});
