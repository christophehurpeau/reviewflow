import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { log } from "./log.ts";
import { readShellEnvironment } from "./shellEnvironment.ts";

vi.mock("./log.ts", () => ({ log: { warn: vi.fn() } }));

let directory = "";
beforeEach(() => {
  vi.mocked(log.warn).mockClear();
  directory = mkdtempSync(join(tmpdir(), "reviewflow-shell-"));
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

/** The environment read through a shell which runs `body`, `$2` its command. */
const read = (body: string): Promise<NodeJS.ProcessEnv> => {
  const shell = join(directory, "shell");
  writeFileSync(shell, `#!/bin/sh\nexport GH_TOKEN=secret\n${body}\n`);
  chmodSync(shell, 0o755);
  return readShellEnvironment(
    { PATH: "/usr/bin:/bin", SHELL: shell, OWN: "kept" },
    1000,
  );
};

const logged = (): string => JSON.stringify(vi.mocked(log.warn).mock.calls);

describe.skipIf(process.platform === "win32")("readShellEnvironment", () => {
  test("adds the environment of the shell", async () => {
    expect(await read('/bin/sh -c "$2"')).toMatchObject({
      GH_TOKEN: "secret",
      OWN: "kept",
    });
    expect(log.warn).not.toHaveBeenCalled();
  });

  test("uses what a shell which ends with an error printed", async () => {
    expect(await read('/bin/sh -c "$2"; exit 3')).toMatchObject({
      GH_TOKEN: "secret",
    });
    expect(logged()).toContain("code 3");
    expect(logged()).not.toContain("secret");
  });

  test("uses what a shell which hangs afterwards printed", async () => {
    expect(await read('/bin/sh -c "$2"; exec sleep 20')).toMatchObject({
      GH_TOKEN: "secret",
    });
    expect(logged()).toContain("signal SIGKILL, killed true");
    expect(logged()).not.toContain("secret");
  });

  test("keeps its own when the shell prints a part of it", async () => {
    const environment = await read(
      "printf '__reviewflow_environment__'; env; echo secret >&2; exit 1",
    );
    expect(environment).not.toHaveProperty("GH_TOKEN");
    expect(environment).toHaveProperty("OWN", "kept");
    expect(logged()).toContain("not read");
    expect(logged()).not.toContain("secret");
  });

  test("keeps its own when there is no such shell", async () => {
    expect(
      await readShellEnvironment({ SHELL: join(directory, "none") }),
    ).toHaveProperty("SHELL");
    expect(logged()).toContain("code ENOENT");
  });
});
