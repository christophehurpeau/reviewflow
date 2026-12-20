import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  generateAccountOptionsFiles,
  repositoryRoot,
} from "../../scripts/accountOptionsGeneratedFiles.ts";

describe("files generated from the docs of the options", () => {
  test.each(Object.entries(generateAccountOptionsFiles()))(
    "%s is up to date: run `pnpm --filter @reviewflow/modules run build:docs`",
    (path, content) => {
      expect(readFileSync(join(repositoryRoot, path), "utf8")).toBe(content);
    },
  );
});
