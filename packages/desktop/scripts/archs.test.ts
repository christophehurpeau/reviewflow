import { describe, expect, test } from "vitest";
import type { Binary } from "./archs.ts";
import { findArchProblems, readArchs } from "./archs.ts";

const header = (write: (buffer: Buffer) => void): Buffer => {
  const buffer = Buffer.alloc(256);
  write(buffer);
  return buffer;
};
const mach = (cpu: number): Buffer =>
  header((buffer) => {
    buffer.writeUInt32LE(0xfe_ed_fa_cf, 0);
    buffer.writeUInt32LE(cpu, 4);
  });
const universal = header((buffer) => {
  buffer.writeUInt32BE(0xca_fe_ba_be, 0);
  buffer.writeUInt32BE(2, 4);
  buffer.writeUInt32BE(0x01_00_00_07, 8);
  buffer.writeUInt32BE(0x01_00_00_0c, 28);
});
const elf = (machine: number): Buffer =>
  header((buffer) => {
    buffer.write("\u{7F}ELF", 0, "latin1");
    buffer.writeUInt16LE(machine, 18);
  });
const windows = (machine: number): Buffer =>
  header((buffer) => {
    buffer.write("MZ", 0, "latin1");
    buffer.writeUInt32LE(128, 0x3c);
    buffer.write("PE\0\0", 128, "latin1");
    buffer.writeUInt16LE(machine, 132);
  });

describe("readArchs", () => {
  test.each<[string, Buffer, string[] | null]>([
    ["macOS arm64", mach(0x01_00_00_0c), ["arm64"]],
    ["macOS x64", mach(0x01_00_00_07), ["x64"]],
    ["macOS universal", universal, ["x64", "arm64"]],
    ["Linux x64", elf(62), ["x64"]],
    ["Linux arm64", elf(183), ["arm64"]],
    ["Windows x64", windows(0x86_64), ["x64"]],
    ["Windows arm64", windows(0xaa_64), ["arm64"]],
    ["Windows ia32", windows(0x01_4c), ["ia32"]],
    ["an unknown processor", elf(8), ["0x8"]],
    ["a text", Buffer.from("#!/bin/sh\n".repeat(20)), null],
    ["an empty file", Buffer.alloc(0), null],
  ])("reads %s", (_name, buffer, expected) => {
    expect(readArchs(buffer)).toEqual(expected);
  });
});

describe("findArchProblems", () => {
  const executable = "Contents/MacOS/reviewflow";
  const binaries: Binary[] = [
    { path: executable, archs: ["arm64"] },
    { path: "Contents/Frameworks/Electron Framework", archs: ["arm64"] },
    { path: "Contents/Resources/parser.node", archs: ["arm64"] },
  ];

  test("finds none in an app of its arch", () => {
    expect(findArchProblems("arm64", executable, binaries)).toEqual([]);
  });

  test("names what is of another arch", () => {
    expect(
      findArchProblems("arm64", executable, [
        ...binaries,
        { path: "other.node", archs: ["x64"] },
        { path: "universal", archs: ["x64", "arm64"] },
      ]),
    ).toEqual(["other.node is for x64", "universal is for x64 and arm64"]);
    expect(findArchProblems("x64", executable, binaries)).toHaveLength(3);
  });

  test("does not pass an app where nothing was found", () => {
    expect(findArchProblems("arm64", executable, [])).toEqual([
      `${executable} is not an executable`,
      "the binding of the parser is missing",
    ]);
  });

  test("accepts the ia32 helper of the Windows installer", () => {
    expect(
      findArchProblems("x64", "reviewflow.exe", [
        { path: "reviewflow.exe", archs: ["x64"] },
        { path: "parser.node", archs: ["x64"] },
        { path: "resources/elevate.exe", archs: ["ia32"] },
      ]),
    ).toEqual([]);
  });
});
