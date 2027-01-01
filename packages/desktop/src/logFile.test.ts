import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { openLogFile } from "./logFile.ts";

let directory = "";
let path = "";
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "reviewflow-log-"));
  path = join(directory, "logs/app.log");
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

test("goes on in the file of the last start", () => {
  openLogFile(path, 100).write("one\n");
  openLogFile(path, 100).write("two\n");
  expect(readFileSync(path, "utf8")).toBe("one\ntwo\n");
});

test("starts another file while it writes, and keeps only the last one", () => {
  const file = openLogFile(path, 10);
  for (const text of ["first 1234", "second 123", "third"]) file.write(text);
  expect(readFileSync(path, "utf8")).toBe("third");
  expect(readFileSync(`${path}.old`, "utf8")).toBe("second 123");
  expect(readdirSync(join(directory, "logs"))).toHaveLength(2);
});

test("starts another file when the one found is full", () => {
  openLogFile(path, 10);
  writeFileSync(path, "full enough");
  openLogFile(path, 10).write("new");
  expect(readFileSync(path, "utf8")).toBe("new");
});

test.skipIf(process.platform === "win32")("is only read by its user", () => {
  const file = openLogFile(path, 3);
  file.write("abc");
  file.write("d");
  expect(statSync(path).mode % 0o1000).toBe(0o600);
  expect(statSync(`${path}.old`).mode % 0o1000).toBe(0o600);
});

test("does not throw where it cannot write", () => {
  writeFileSync(join(directory, "logs"), "a file, not a folder");
  expect(() => {
    openLogFile(path, 10).write("text");
  }).not.toThrow();
});
