import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { renderAccountOptionsMarkdown } from "../src/account-options/accountOptionsMarkdown.ts";
import {
  ACCOUNT_OPTIONS_SCHEMA_PATH,
  createAccountOptionsSchema,
} from "../src/account-options/accountOptionsSchema.ts";

export const repositoryRoot = fileURLToPath(
  new URL("../../..", import.meta.url),
);

/** formatted as `pnpm lint` would, so that it leaves them alone */
const format = (content: string, path: string): string =>
  execFileSync(
    `${repositoryRoot}node_modules/.bin/oxfmt`,
    [`--stdin-filepath=${path}`],
    { cwd: repositoryRoot, input: content, encoding: "utf8" },
  );

/** the files generated from the docs of the options, by repository path */
export const generateAccountOptionsFiles = (): Record<string, string> => {
  const files: Record<string, string> = {
    "docs/account-options.md": renderAccountOptionsMarkdown(),
    [`packages/webapp/public${ACCOUNT_OPTIONS_SCHEMA_PATH}`]: `${JSON.stringify(
      createAccountOptionsSchema("reviewflow"),
      null,
      2,
    )}\n`,
  };
  return Object.fromEntries(
    Object.entries(files).map(([path, content]) => [
      path,
      format(content, path),
    ]),
  );
};
