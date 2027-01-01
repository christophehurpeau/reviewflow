import { createRequire } from "node:module";
import path from "node:path";

/** The version of the sdk, which is not the one at the root of the repository. */
export const findParserPackage = (): string => {
  const { resolve } = createRequire(
    path.join(import.meta.dirname, "../../sdk/package.json"),
  );
  return path.dirname(resolve("oxc-parser/package.json"));
};
