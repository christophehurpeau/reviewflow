import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  generateAccountOptionsFiles,
  repositoryRoot,
} from "./accountOptionsGeneratedFiles.ts";

for (const [path, content] of Object.entries(generateAccountOptionsFiles())) {
  const absolutePath = join(repositoryRoot, path);
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, content);
}
