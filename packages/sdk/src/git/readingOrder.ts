import {
  groupDiffPaths,
  packageOf,
  packagesInListing,
} from "../diff/groupDiffPaths.ts";
import type { IsPackage } from "../diff/groupDiffPaths.ts";
import { isTypescriptPath, orderForReading } from "../diff/readingOrder.ts";
import type { DiffReadingOrderResponse } from "../diff/types.ts";
import { isSha } from "../utils/isSha.ts";
import { createBindingsParser } from "./bindingsParser.ts";
import type { BindingsParser } from "./bindingsParser.ts";
import {
  dependencyNamesOf,
  readManifests,
  resolveLocalSpecifier,
} from "./manifests.ts";
import type { Manifest } from "./manifests.ts";
import { listTree } from "./packages.ts";
import { ensureCommits } from "./pullRequestDiff.ts";
import { readNumstat } from "./readBranchDiff.ts";
import { catFiles, git } from "./run.ts";

/**
 * How many unchanged files an import is followed through to reach a changed
 * one: a barrel `index.ts` is one, a barrel re-exporting a barrel two.
 */
const maxUnchangedHops = 2;

/** Past this many changed files, as many as a diff shows, no import is read. */
const maxOrderedFiles = 1000;

/** Wall time after which the imports are given up. */
const maxReadMs = 15_000;

interface ReadImportsParams {
  checkout: string;
  head: string;
  changed: readonly string[];
  exists: (path: string) => boolean;
  isPackage: IsPackage;
  manifests: ReadonlyMap<string, Manifest>;
}

/**
 * The resolved imports within the package of the changed TypeScript files,
 * and of the unchanged files of the same package they reach within
 * `maxUnchangedHops`. Those read so far past `maxReadMs`.
 */
const readImportsWith = async (
  parser: BindingsParser,
  { checkout, head, changed, exists, isPackage, manifests }: ReadImportsParams,
): Promise<Map<string, string[]>> => {
  const deadline = Date.now() + maxReadMs;
  const changedSet = new Set(changed);
  const imports = new Map<string, string[]>();
  let toRead = changed.filter((path) => isTypescriptPath(path) && exists(path));
  for (let hop = 0; hop <= maxUnchangedHops && toRead.length > 0; hop++) {
    const contents = await catFiles(checkout, head, toRead);
    const read = await parser.run(
      [...contents].map(([path, source]) => ({
        kind: "imports" as const,
        path,
        source,
      })),
      deadline,
    );
    if (read === null) break;
    const specifiersOf = new Map(
      [...contents.keys()].map((path, index) => [path, read[index]]),
    );
    const next = new Set<string>();
    for (const path of toRead) {
      const resolved = (specifiersOf.get(path) ?? [])
        .map((specifier) =>
          resolveLocalSpecifier({ from: path, specifier, exists, manifests }),
        )
        .filter((target) => target !== null);
      imports.set(path, resolved);
      const ownPackage = packageOf(path, isPackage);
      for (const target of resolved) {
        if (changedSet.has(target) || imports.has(target)) continue;
        if (packageOf(target, isPackage) === ownPackage) next.add(target);
      }
    }
    toRead = [...next];
  }
  return imports;
};

const readImports = async (
  params: ReadImportsParams,
  signal: AbortSignal | undefined,
): Promise<Map<string, string[]>> => {
  const parser = createBindingsParser({ signal });
  try {
    return await readImportsWith(parser, params);
  } finally {
    await parser.close();
  }
};

/**
 * Which package directory depends on which: a dependency of any kind naming
 * another package of the repository.
 */
const packageDependencies = (
  manifests: ReadonlyMap<string, Manifest>,
): Map<string, Set<string>> => {
  const directoryOfName = new Map<string, string>();
  for (const [directory, { name }] of manifests) {
    if (typeof name === "string") directoryOfName.set(name, directory);
  }
  return new Map(
    [...manifests].map(([directory, manifest]) => [
      directory,
      new Set(
        dependencyNamesOf(manifest).flatMap((name) => {
          const dependency = directoryOfName.get(name);
          return dependency === undefined || dependency === directory
            ? []
            : [dependency];
        }),
      ),
    ]),
  );
};

export interface ReadingOrderRequest {
  /** the registered checkout, resolved by the caller */
  checkout: string;
  head: string;
  base: string;
  /** stops the fetch and the parsing when the caller no longer wants the answer */
  signal?: AbortSignal;
}

/**
 * The files of the range `/api/prs/diff` reads (head against its merge base
 * with base), with whitespace shown, ordered for reading. The commits are
 * fetched by sha when the checkout lacks them, as the diff does. Past
 * `maxOrderedFiles`, by package and by path only.
 */
export const readReadingOrder = async ({
  checkout,
  head,
  base,
  signal,
}: ReadingOrderRequest): Promise<DiffReadingOrderResponse> => {
  if (!isSha(head) || !isSha(base)) {
    throw new Error("head and base must be commit shas");
  }
  await ensureCommits(checkout, [head, base], undefined, signal);
  const mergeBaseOutput = await git(checkout, ["merge-base", base, head]);
  const mergeBase = mergeBaseOutput.trim();
  const numstat = await readNumstat(checkout, [mergeBase, head], []);
  const changed = numstat.map(({ path }) => path);
  const tree = await listTree(checkout, head);
  const inTree = new Set(tree);
  const exists = (path: string): boolean => inTree.has(path);
  const isPackage = packagesInListing(tree);
  const manifests = await readManifests(checkout, head, tree);
  const imports =
    changed.length > maxOrderedFiles
      ? new Map<string, string[]>()
      : await readImports(
          { checkout, head, changed, exists, isPackage, manifests },
          signal,
        );
  return {
    groups: orderForReading({
      groups: groupDiffPaths(isPackage, changed),
      imports,
      dependsOn: packageDependencies(manifests),
    }),
  };
};
