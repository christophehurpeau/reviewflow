import { posix } from "node:path";

const marker = "__reviewflow_environment__";

/** For any shell: its startup files may print too, before and after. */
export const printEnvironmentCommand = `printf %s ${marker}; /usr/bin/env -0; printf %s ${marker}; exit`;

/** What `printEnvironmentCommand` printed, or null. */
export const parseEnvironment = (
  output: string,
): Record<string, string> | null => {
  const [, written, end] = output.split(marker);
  if (written === undefined || end === undefined) return null;
  return Object.fromEntries(
    written
      .split("\0")
      .map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at), line.slice(at + 1)] as const;
      })
      .filter(([name]) => name !== ""),
  );
};

const isInside = (directory: string, path: string): boolean => {
  const relative = posix.relative(directory, path);
  return relative !== ".." && !relative.startsWith("../");
};

/** Not one started by an AppImage, whose variables it has too. */
export const isInAppImage = (
  { APPIMAGE: file, APPDIR: directory }: NodeJS.ProcessEnv,
  executable: string,
): boolean => !!file && !!directory && isInside(directory, executable);

/** The ones the script starting an AppImage adds its directory to. */
const appImageLists = [
  "GSETTINGS_SCHEMA_DIR",
  "LD_LIBRARY_PATH",
  "PATH",
  "XDG_DATA_DIRS",
];
const appImageVariables = new Set([
  "APPDIR",
  "APPIMAGE",
  "APPIMAGE_SILENT_INSTALL",
  "ARGV0",
  "OWD",
]);

/**
 * Without what an AppImage adds for itself: git and gh would load its libraries
 * in place of those of the system.
 */
export const withoutAppImage = (
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv => {
  const { APPDIR: directory } = environment;
  if (!directory) return environment;
  const isOfSystem = (path: string): boolean =>
    path !== "" && !isInside(directory, path);
  return Object.fromEntries(
    Object.entries(environment).flatMap(([name, value]) => {
      if (appImageVariables.has(name)) return [];
      if (!appImageLists.includes(name)) return [[name, value]];
      const kept = value?.split(":").filter(isOfSystem).join(":");
      return kept ? [[name, kept]] : [];
    }),
  );
};
