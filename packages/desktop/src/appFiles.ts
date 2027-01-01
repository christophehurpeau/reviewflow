import { join, sep } from "node:path";

const decodePath = (pathname: string): string | undefined => {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
};

/** Not a script nor an image, whose absence is to be told. */
const isPagePath = (path: string): boolean => !/\.\w+$/.test(path);

/** The files that may answer, the first found wins. None out of the directory. */
export const getAppFileCandidates = (
  directory: string,
  url: string,
): string[] => {
  const path = decodePath(new URL(url).pathname);
  if (path === undefined) return [];
  const names = [
    ...(path === "/" ? [] : [`${path}.html`, `${path}/index.html`, path]),
    ...(isPagePath(path) ? ["/index.html"] : []),
  ];
  return names
    .map((name) => join(directory, name))
    .filter((file) => file.startsWith(`${directory}${sep}`));
};
