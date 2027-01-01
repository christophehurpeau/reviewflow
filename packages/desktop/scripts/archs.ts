/** The archs compiled code is for, read from its header, whatever the system. */

export interface Binary {
  /** in the app */
  path: string;
  archs: string[];
}

const machArchs: Record<number, string> = {
  0x01_00_00_07: "x64",
  0x01_00_00_0c: "arm64",
};
const windowsArchs: Record<number, string> = {
  0x01_4c: "ia32",
  0x86_64: "x64",
  0xaa_64: "arm64",
};
const linuxArchs: Record<number, string> = {
  3: "ia32",
  62: "x64",
  183: "arm64",
};

/** enough for the headers read below */
export const headerSize = 4096;

const nameOf = (archs: Record<number, string>, value: number): string =>
  archs[value] ?? `0x${value.toString(16)}`;

/** null for a file which is no compiled code. */
export const readArchs = (header: Buffer): string[] | null => {
  if (header.length < 64) return null;
  const magic = header.readUInt32BE(0);
  // Mach-O, then several of them in one file
  if (magic === 0xcf_fa_ed_fe) {
    return [nameOf(machArchs, header.readUInt32LE(4))];
  }
  if (magic === 0xca_fe_ba_be || magic === 0xca_fe_ba_bf) {
    const entrySize = magic === 0xca_fe_ba_be ? 20 : 32;
    const count = header.readUInt32BE(4);
    if (8 + count * entrySize > header.length) return null;
    return Array.from({ length: count }, (_, index) =>
      nameOf(machArchs, header.readUInt32BE(8 + index * entrySize)),
    );
  }
  // ELF
  if (magic === 0x7f_45_4c_46) {
    return [nameOf(linuxArchs, header.readUInt16LE(18))];
  }
  // PE
  if (header.toString("latin1", 0, 2) === "MZ") {
    const offset = header.readUInt32LE(0x3c);
    if (
      offset + 6 > header.length ||
      header.toString("latin1", offset, offset + 4) !== "PE\0\0"
    ) {
      return null;
    }
    return [nameOf(windowsArchs, header.readUInt16LE(offset + 4))];
  }
  return null;
};

/** ia32 whatever the app is: what the installer of Windows asks the admin with */
const ofAnyArch = new Set(["resources/elevate.exe"]);

/** Why an app is not one of `arch`, empty when all of it is. */
export const findArchProblems = (
  arch: string,
  executable: string,
  binaries: readonly Binary[],
): string[] => {
  const problems = binaries
    .filter(
      ({ path, archs }) =>
        !ofAnyArch.has(path) && (archs.length !== 1 || archs[0] !== arch),
    )
    .map(({ path, archs }) => `${path} is for ${archs.join(" and ")}`);
  if (binaries.every(({ path }) => path !== executable)) {
    problems.push(`${executable} is not an executable`);
  }
  if (binaries.every(({ path }) => !path.endsWith(".node"))) {
    problems.push("the binding of the parser is missing");
  }
  return problems;
};
