import { builtinModules } from "node:module";
import type {
  DiffExportImpact,
  DiffFileImpacts,
  DiffImpactsResponse,
} from "../diff/impacts.ts";
import {
  expand,
  isAttachablePath,
  isTypescriptPath,
  resolveRelative,
  specificity,
  targetOf,
} from "../diff/readingOrder.ts";
import { isSha } from "../utils/isSha.ts";
import { createBindingsParser } from "./bindingsParser.ts";
import type { BindingsParser } from "./bindingsParser.ts";
import {
  dependencyNamesOf,
  manifestDirectoryOf,
  readManifests,
  resolveLocalSpecifier,
} from "./manifests.ts";
import type { Manifest } from "./manifests.ts";
import { starSpecifiers } from "./moduleBindings.ts";
import type { LineRange, ModuleSummary } from "./moduleBindings.ts";
import { ensureCommits } from "./pullRequestDiff.ts";
import { readNumstat, submoduleFlags } from "./readBranchDiff.ts";
import type { NumstatEntry } from "./readBranchDiff.ts";
import { catFiles, git } from "./run.ts";

/**
 * Past this many TypeScript files at `head`, nothing is analyzed. Measured cold
 * at about 0.2 ms per file (1.3 s for a 7,400-file monorepo, one commit
 * range). This bound, about 2.7 times that tree, is not measured: 4 to 5 s
 * cold by extrapolation.
 */
export const maxTypescriptFiles = 20_000;

/**
 * Wall time after which reading and parsing the blobs not cached gives up.
 * What was parsed stays cached, so the next read gets further.
 */
export const maxReadMs = 15_000;

const batchSize = 250;
const diffChunkSize = 200;
const maxTreeBuffer = 256 * 1024 * 1024;

/** Parsed bindings by blob oid: the same content parses once, whatever the commit. */
export interface BindingsCache {
  get: (oid: string) => ModuleSummary | undefined;
  set: (oid: string, summary: ModuleSummary) => void;
}

export const defaultCacheEntries = 2 * maxTypescriptFiles;

/** Bounded, evicting the blob least recently read or written. */
export const createBindingsCache = (
  maxEntries: number = defaultCacheEntries,
): BindingsCache => {
  const entries = new Map<string, ModuleSummary>();
  return {
    get: (oid) => {
      const summary = entries.get(oid);
      if (summary === undefined) return undefined;
      entries.delete(oid);
      entries.set(oid, summary);
      return summary;
    },
    set: (oid, summary) => {
      entries.delete(oid);
      entries.set(oid, summary);
      for (const oldest of entries.keys()) {
        if (entries.size <= maxEntries) break;
        entries.delete(oldest);
      }
    },
  };
};

interface TreeBlob {
  path: string;
  oid: string;
}

/** The files at `sha` with their blob oids; a submodule is not one. */
const listBlobs = async (
  checkout: string,
  sha: string,
  signal: AbortSignal | undefined,
): Promise<TreeBlob[]> => {
  const listing = await git(checkout, ["ls-tree", "-r", "-z", sha], {
    maxBuffer: maxTreeBuffer,
    signal,
  });
  return listing.split("\0").flatMap((record) => {
    const tab = record.indexOf("\t");
    if (tab === -1) return [];
    const [, type, oid] = record.slice(0, tab).split(" ");
    return type === "blob" && oid !== undefined
      ? [{ path: record.slice(tab + 1), oid }]
      : [];
  });
};

const isInNodeModules = (path: string): boolean =>
  path.split("/").includes("node_modules");

const emptySummary: ModuleSummary = { exports: [], imports: [], reExports: [] };
const unreadSummary: ModuleSummary = { ...emptySummary, unread: true };

const chunksOf = <Item>(items: readonly Item[], size: number): Item[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

interface ReadSummariesParams {
  checkout: string;
  head: string;
  blobs: readonly TreeBlob[];
  cache: BindingsCache;
  budgetMs: number;
  parser: BindingsParser;
  signal: AbortSignal | undefined;
}

/**
 * The summary of every blob, by oid: from the cache, else read and parsed in
 * batches of files. null past `budgetMs`.
 */
const readSummaries = async ({
  checkout,
  head,
  blobs,
  cache,
  budgetMs,
  parser,
  signal,
}: ReadSummariesParams): Promise<Map<string, ModuleSummary> | null> => {
  const summaries = new Map<string, ModuleSummary>();
  const missing = new Map<string, string>();
  for (const { oid, path } of blobs) {
    const cached = cache.get(oid);
    if (cached === undefined) missing.set(oid, path);
    else summaries.set(oid, cached);
  }
  const deadline = Date.now() + budgetMs;
  for (const batch of chunksOf([...missing], batchSize)) {
    if (Date.now() > deadline) return null;
    const contents = await catFiles(
      checkout,
      head,
      batch.map(([, path]) => path),
      { signal },
    );
    const read = batch.filter(([, path]) => contents.has(path));
    const parsed = await parser.run(
      read.map(([, path]) => ({
        kind: "summary" as const,
        path,
        source: contents.get(path)!,
      })),
      deadline,
    );
    if (parsed === null) return null;
    const summaryOf = new Map(
      read.map(([oid], index) => [oid, parsed[index] ?? unreadSummary]),
    );
    for (const [oid] of batch) {
      const summary = summaryOf.get(oid) ?? emptySummary;
      summaries.set(oid, summary);
      cache.set(oid, summary);
    }
  }
  return summaries;
};

const hunkHeader = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

/**
 * The lines of the new side a `git diff -U0` touches, by file. A pure deletion
 * touches the line it sits before.
 */
export const parseTouchedLines = (diff: string): Map<string, LineRange[]> => {
  const touched = new Map<string, LineRange[]>();
  let current: LineRange[] | null = null;
  // an added line `++ b/x` is printed `+++ b/x` in a hunk body
  let inFileHeader = false;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      current = null;
      inFileHeader = true;
    } else if (inFileHeader && line.startsWith("+++ ")) {
      const path = line.slice(4).split("\t")[0]!;
      if (path.startsWith("b/")) {
        current = touched.get(path.slice(2)) ?? [];
        touched.set(path.slice(2), current);
      }
    } else if (line.startsWith("@@")) {
      inFileHeader = false;
      const match = hunkHeader.exec(line);
      if (current === null || match === null) continue;
      const start = Number(match[1]);
      const count = match[2] === undefined ? 1 : Number(match[2]);
      current.push(
        count === 0
          ? { start: start + 1, end: start + 1 }
          : { start, end: start + count - 1 },
      );
    }
  }
  return touched;
};

interface ReadTouchedLinesParams {
  checkout: string;
  mergeBase: string;
  head: string;
  entries: readonly NumstatEntry[];
  signal: AbortSignal | undefined;
}

const readTouchedLines = async ({
  checkout,
  mergeBase,
  head,
  entries,
  signal,
}: ReadTouchedLinesParams): Promise<Map<string, LineRange[]>> => {
  const touched = new Map<string, LineRange[]>();
  // both sides of a rename stay in one chunk, or it is read as an added file
  for (const chunk of chunksOf(entries, diffChunkSize)) {
    const diff = await git(
      checkout,
      [
        "-c",
        "core.quotePath=false",
        "diff",
        "-U0",
        "-M",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-relative",
        ...submoduleFlags,
        "--src-prefix=a/",
        "--dst-prefix=b/",
        mergeBase,
        head,
        "--",
        ...chunk.flatMap(({ paths }) =>
          paths.map((path) => `:(literal)${path}`),
        ),
      ],
      { maxBuffer: maxTreeBuffer, signal },
    );
    for (const [path, ranges] of parseTouchedLines(diff)) {
      touched.set(path, ranges);
    }
  }
  return touched;
};

/** `@scope/name/sub/path` as `@scope/name` and `./sub/path`. */
const splitPackageSpecifier = (
  specifier: string,
): { name: string; subpath: string } => {
  const segments = specifier.split("/");
  const nameLength = specifier.startsWith("@") ? 2 : 1;
  const rest = segments.slice(nameLength).join("/");
  return {
    name: segments.slice(0, nameLength).join("/"),
    subpath: rest === "" ? "." : `./${rest}`,
  };
};

const builtins = new Set(builtinModules);

const urlScheme = /^[a-z][a-z0-9+.-]*:/;

/** `@scope/name` as `@types/scope__name`, `name` as `@types/name`. */
const typesPackageOf = (name: string): string =>
  `@types/${name.startsWith("@") ? name.slice(1).replace("/", "__") : name}`;

/** `@/lib` and `~/lib` are aliases whatever the manifests say. */
const isConventionalAlias = (specifier: string): boolean =>
  specifier.startsWith("@/") || specifier.startsWith("~");

/** What is neither the repository's nor a path alias: a built-in, a URL-like specifier, an absolute path. */
const isBuiltinOrUrl = (specifier: string, name: string): boolean =>
  urlScheme.test(specifier) ||
  specifier.startsWith("/") ||
  builtins.has(specifier) ||
  builtins.has(name);

/**
 * What a specifier names. A relative or `#` specifier naming no file is
 * `external`: every changed file exists at `head`, so it is never one of them.
 * So is a bare specifier that is a node built-in or a dependency of the
 * importing package (or of the root's). `alias` and `workspaceMiss` are the
 * ones that could hide a user of a changed file: a bare specifier that is
 * none of those, taken for a `paths` alias resolved within the importer's
 * package; a workspace package whose entry names no file (`directory`: where
 * that package is).
 */
type Resolution =
  | { kind: "alias" }
  | { kind: "external" }
  | { kind: "file"; path: string }
  | { kind: "workspaceMiss"; directory: string };

const external: Resolution = { kind: "external" };

interface ResolverParams {
  exists: (path: string) => boolean;
  manifests: ReadonlyMap<string, Manifest>;
}

const createResolver = ({
  exists,
  manifests,
}: ResolverParams): ((from: string, specifier: string) => Resolution) => {
  const directoryOfName = new Map<string, string>();
  for (const [directory, { name }] of manifests) {
    if (typeof name === "string") directoryOfName.set(name, directory);
  }
  const dependenciesByDirectory = new Map<string, Set<string>>();
  const dependenciesOf = (directory: string): ReadonlySet<string> => {
    const known = dependenciesByDirectory.get(directory);
    if (known !== undefined) return known;
    const manifest = manifests.get(directory);
    const names = new Set(
      manifest === undefined ? [] : dependencyNamesOf(manifest),
    );
    dependenciesByDirectory.set(directory, names);
    return names;
  };
  /** declared by the nearest `package.json` of the importer, or by the root's */
  const isDependencyOf = (from: string, name: string): boolean => {
    const nearest = manifestDirectoryOf(from, manifests);
    const wanted = [name, typesPackageOf(name)];
    return [nearest, ""].some(
      (directory) =>
        directory !== null &&
        wanted.some((candidate) => dependenciesOf(directory).has(candidate)),
    );
  };

  /** a target of a manifest, relative to its directory */
  const resolveTarget = (directory: string, target: unknown): string | null =>
    typeof target === "string" && target.startsWith("./")
      ? resolveRelative(`${directory}/package.json`, target, exists)
      : null;

  const resolveInPackage = (
    directory: string,
    subpath: string,
  ): string | null => {
    const manifest = manifests.get(directory)!;
    const { exports } = manifest;
    if (exports === undefined) {
      return subpath === "."
        ? resolveTarget(directory, targetOf(manifest.types) ?? manifest.main)
        : resolveRelative(`${directory}/package.json`, subpath, exists);
    }
    const isSubpathMap =
      typeof exports === "object" &&
      exports !== null &&
      Object.keys(exports).some((key) => key.startsWith("."));
    if (!isSubpathMap) {
      return subpath === "."
        ? resolveTarget(directory, targetOf(exports))
        : null;
    }
    const patterns = Object.entries(exports as Record<string, unknown>)
      .filter(([pattern]) => pattern.startsWith("."))
      .toSorted(([left], [right]) => specificity(right) - specificity(left));
    for (const [pattern, value] of patterns) {
      const captured = expand(pattern, subpath);
      if (captured === null) continue;
      const target = targetOf(value);
      return resolveTarget(
        directory,
        typeof target === "string" ? target.replace("*", captured) : null,
      );
    }
    return null;
  };

  return (from, specifier) => {
    if (specifier.startsWith(".") || specifier.startsWith("#")) {
      const path = resolveLocalSpecifier({
        from,
        specifier,
        exists,
        manifests,
      });
      return path === null ? external : { kind: "file", path };
    }
    if (isConventionalAlias(specifier)) return { kind: "alias" };
    const { name, subpath } = splitPackageSpecifier(specifier);
    const directory = directoryOfName.get(name);
    if (directory !== undefined) {
      const path = resolveInPackage(directory, subpath);
      return path === null
        ? { kind: "workspaceMiss", directory }
        : { kind: "file", path };
    }
    if (isBuiltinOrUrl(specifier, name) || isDependencyOf(from, name)) {
      return external;
    }
    return { kind: "alias" };
  };
};

const maxStarHops = 4;

interface ReadSummariesAtParams {
  checkout: string;
  ref: string;
  roots: readonly string[];
  resolveFile: (from: string, specifier: string) => string | null;
  parser: BindingsParser;
  deadline: number;
  signal: AbortSignal | undefined;
}

/**
 * The summaries of `roots` at `ref`, and of the modules their `export *` reach,
 * within `maxStarHops`. A file missing at `ref`, or that cannot be parsed in
 * time, has none.
 */
const readSummariesAt = async ({
  checkout,
  ref,
  roots,
  resolveFile,
  parser,
  deadline,
  signal,
}: ReadSummariesAtParams): Promise<Map<string, ModuleSummary>> => {
  const found = new Map<string, ModuleSummary>();
  let toRead = [...new Set(roots)];
  for (let hop = 0; hop < maxStarHops && toRead.length > 0; hop++) {
    const contents = await catFiles(checkout, ref, toRead, { signal });
    const files = [...contents].map(([path, source]) => ({
      kind: "summary" as const,
      path,
      source,
    }));
    const parsed = await parser.run(files, deadline);
    if (parsed === null) break;
    const next = new Set<string>();
    for (const [index, { path }] of files.entries()) {
      const summary = parsed[index];
      if (summary == null) continue;
      found.set(path, summary);
      for (const specifier of starSpecifiers(summary.reExports)) {
        const target = resolveFile(path, specifier);
        if (target !== null && !found.has(target)) next.add(target);
      }
    }
    toRead = [...next];
  }
  return found;
};

interface StarNamesParams {
  /** the file holding the `export *` */
  from: string;
  specifier: string;
  summaryOf: (path: string) => ModuleSummary | undefined;
  resolveFile: (from: string, specifier: string) => string | null;
}

/**
 * The names an `export * from` passes on: those of its target, and of the
 * targets of the `export *` of that one, `default` apart. null when a module
 * of the chain is unknown.
 */
const starNames = ({
  from,
  specifier,
  summaryOf,
  resolveFile,
}: StarNamesParams): string[] | null => {
  const names = new Set<string>();
  const visited = new Set<string>();
  const pending = [{ importer: from, request: specifier }];
  while (pending.length > 0) {
    const { importer, request } = pending.pop()!;
    const target = resolveFile(importer, request);
    if (target === null) return null;
    if (visited.has(target)) continue;
    visited.add(target);
    const summary = summaryOf(target);
    if (summary?.unread !== undefined || summary === undefined) return null;
    for (const name of summary.exports) {
      if (name !== "default") names.add(name);
    }
    for (const next of starSpecifiers(summary.reExports)) {
      pending.push({ importer: target, request: next });
    }
  }
  return [...names];
};

interface Passer {
  from: string;
  exported: string;
}

/** By file, then by the name used of it, `*` for all of them. */
type ByFileAndName<Item> = Map<string, Map<string, Item[]>>;

interface ReverseGraph {
  /** the files importing it */
  importers: ByFileAndName<string>;
  reExporters: ByFileAndName<Passer>;
  /** the packages holding an import that resolves to no file of the tree */
  unresolvedIn: ReadonlySet<string>;
}

const pushUse = <Item>(
  uses: ByFileAndName<Item>,
  file: string,
  name: string,
  item: Item,
): void => {
  const byName = uses.get(file) ?? new Map<string, Item[]>();
  uses.set(file, byName);
  const items = byName.get(name);
  if (items === undefined) byName.set(name, [item]);
  else items.push(item);
};

const usesOf = <Item>(
  uses: ByFileAndName<Item>,
  file: string,
  name: string,
): Item[] => uses.get(file)?.get(name) ?? [];

interface BuildGraphParams {
  files: ReadonlyMap<string, ModuleSummary>;
  resolve: (from: string, specifier: string) => Resolution;
  /** the directory of the package holding a file, `.` for the root's */
  packageOfFile: (path: string) => string;
  /** the packages holding a changed TypeScript file */
  changedPackages: ReadonlySet<string>;
}

const buildGraph = ({
  files,
  resolve,
  packageOfFile,
  changedPackages,
}: BuildGraphParams): ReverseGraph => {
  const importers: ByFileAndName<string> = new Map();
  const reExporters: ByFileAndName<Passer> = new Map();
  const unresolvedIn = new Set<string>();
  for (const [path, { imports, reExports, unread }] of files) {
    if (unread) unresolvedIn.add(packageOfFile(path));
    const reach = (specifier: string): string | null => {
      const resolution = resolve(path, specifier);
      const importerPackage = packageOfFile(path);
      if (
        (resolution.kind === "alias" && changedPackages.has(importerPackage)) ||
        (resolution.kind === "workspaceMiss" &&
          changedPackages.has(
            resolution.directory === "" ? "." : resolution.directory,
          ))
      ) {
        unresolvedIn.add(importerPackage);
      }
      return resolution.kind === "file" ? resolution.path : null;
    };
    for (const { specifier, names } of imports) {
      const target = reach(specifier);
      if (target === null) continue;
      for (const name of names) pushUse(importers, target, name, path);
    }
    for (const { specifier, local, exported } of reExports) {
      const target = reach(specifier);
      if (target !== null) {
        pushUse(reExporters, target, local, { from: path, exported });
      }
    }
  }
  return { importers, reExporters, unresolvedIn };
};

/**
 * The files using `name` of `file`, directly or through the modules passing it
 * on (a barrel, with its renames), which are followed and not listed.
 */
const importersOf = (
  { importers, reExporters }: ReverseGraph,
  file: string,
  name: string,
): Set<string> => {
  const found = new Set<string>();
  const visited = new Set([`${file}\0${name}`]);
  const stack: [string, string][] = [[file, name]];
  while (stack.length > 0) {
    const [current, currentName] = stack.pop()!;
    for (const used of [currentName, "*"]) {
      for (const from of usesOf(importers, current, used)) found.add(from);
      for (const { from, exported } of usesOf(reExporters, current, used)) {
        const passesAll = used === "*" && exported === "*";
        if (passesAll && currentName === "default") continue;
        const next: [string, string] = [
          from,
          exported === "*" ? currentName : exported,
        ];
        const key = `${next[0]}\0${next[1]}`;
        if (visited.has(key)) continue;
        visited.add(key);
        stack.push(next);
      }
    }
  }
  found.delete(file);
  return found;
};

export interface ImpactsRequest {
  /** the registered checkout, resolved by the caller */
  checkout: string;
  head: string;
  base: string;
  /** kept by the caller between calls: stepping through commits parses only the blobs that differ */
  cache: BindingsCache;
  /** `maxTypescriptFiles` unless set */
  maxFiles?: number;
  /** `maxReadMs` unless set */
  maxReadMs?: number;
  /** stops git and the parsing when the caller no longer wants the answer */
  signal?: AbortSignal;
}

const analyzeImpacts = async (
  {
    checkout,
    head,
    base,
    cache,
    maxFiles = maxTypescriptFiles,
    maxReadMs: budgetMs = maxReadMs,
    signal,
  }: ImpactsRequest,
  parser: BindingsParser,
): Promise<DiffImpactsResponse> => {
  if (!isSha(head) || !isSha(base)) {
    throw new Error("head and base must be commit shas");
  }
  await ensureCommits(checkout, [head, base], undefined, signal);
  const mergeBaseOutput = await git(checkout, ["merge-base", base, head], {
    signal,
  });
  const mergeBase = mergeBaseOutput.trim();
  const numstat = await readNumstat(checkout, [mergeBase, head], []);

  signal?.throwIfAborted();
  const blobs = await listBlobs(checkout, head, signal);
  const treePaths = blobs.map(({ path }) => path);
  const inTree = new Set(treePaths);
  const typescriptBlobs = blobs.filter(
    ({ path }) => isTypescriptPath(path) && !isInNodeModules(path),
  );
  if (typescriptBlobs.length > maxFiles) {
    return { tooLarge: true, reason: "files" };
  }

  const summaries = await readSummaries({
    checkout,
    head,
    blobs: typescriptBlobs,
    cache,
    budgetMs,
    parser,
    signal,
  });
  if (summaries === null) return { tooLarge: true, reason: "time" };

  const manifests = await readManifests(checkout, head, treePaths);
  signal?.throwIfAborted();
  const files = new Map(
    typescriptBlobs.map(({ path, oid }) => [path, summaries.get(oid)!]),
  );
  const packageOfFile = (path: string): string =>
    manifestDirectoryOf(path, manifests) || ".";
  const analyzed = numstat.filter(({ path }) => files.has(path));
  const resolve = createResolver({
    exists: (path) => inTree.has(path),
    manifests,
  });
  const resolveFile = (from: string, specifier: string): string | null => {
    const resolution = resolve(from, specifier);
    return resolution.kind === "file" ? resolution.path : null;
  };
  const graph = buildGraph({
    files,
    resolve,
    packageOfFile,
    changedPackages: new Set(analyzed.map(({ path }) => packageOfFile(path))),
  });

  const changedSet = new Set(numstat.map(({ path }) => path));
  const notAnalyzed = numstat
    .filter(({ path }) => !files.has(path))
    .map(({ path }) => path);

  const touchedLines = await readTouchedLines({
    checkout,
    mergeBase,
    head,
    entries: analyzed,
    signal,
  });
  const sources = await catFiles(
    checkout,
    head,
    analyzed.map(({ path }) => path),
    { signal },
  );
  const baseSources = await catFiles(
    checkout,
    mergeBase,
    analyzed.map(({ paths }) => paths[0]!),
    { signal },
  );

  const deadline = Date.now() + budgetMs;
  const readable = analyzed.filter(({ path }) => sources.has(path));
  const touchedExports = await parser.run(
    readable.map(({ path, paths }) => ({
      kind: "touched" as const,
      path,
      source: sources.get(path)!,
      baseSource: baseSources.get(paths[0]!) ?? null,
      touchedLines: touchedLines.get(path) ?? [],
    })),
    deadline,
  );
  if (touchedExports === null) return { tooLarge: true, reason: "time" };
  const touchedByPath = new Map(
    readable.map(({ path }, index) => [path, touchedExports[index]]),
  );

  const impacts: DiffFileImpacts[] = [];
  for (const { path, paths } of analyzed) {
    signal?.throwIfAborted();
    const exported = touchedByPath.get(path);
    if (exported == null) {
      notAnalyzed.push(path);
      continue;
    }
    const { touched, removed, touchedStars, removedStars } = exported;
    let starsUnknown = false;
    const known = (names: string[] | null): string[] => {
      if (names === null) starsUnknown = true;
      return names ?? [];
    };
    const starNamesAtHead = (specifier: string): string[] =>
      known(
        starNames({
          from: path,
          specifier,
          summaryOf: (target) => files.get(target),
          resolveFile,
        }),
      );
    const baseSummaries =
      removedStars.length === 0
        ? new Map<string, ModuleSummary>()
        : await readSummariesAt({
            checkout,
            ref: mergeBase,
            roots: removedStars.flatMap(
              (specifier) => resolveFile(paths[0]!, specifier) ?? [],
            ),
            resolveFile,
            parser,
            deadline,
            signal,
          });
    const removedByStars = removedStars.flatMap((specifier) =>
      known(
        starNames({
          from: paths[0]!,
          specifier,
          summaryOf: (target) => baseSummaries.get(target),
          resolveFile,
        }),
      ),
    );
    const headSummary = files.get(path)!;
    const stillExported = new Set([
      ...headSummary.exports,
      ...(removed.length + removedByStars.length === 0
        ? []
        : starSpecifiers(headSummary.reExports).flatMap(starNamesAtHead)),
    ]);
    const touchedNames = new Set([
      ...touched,
      ...touchedStars.flatMap(starNamesAtHead),
    ]);
    const removedNames = new Set(
      [...removed, ...removedByStars].filter(
        (name) => !stillExported.has(name),
      ),
    );
    if (starsUnknown && !notAnalyzed.includes(path)) notAnalyzed.push(path);
    const exports: DiffExportImpact[] = [
      ...[...touchedNames].map((name) => ({ name, removed: false })),
      ...[...removedNames].map((name) => ({ name, removed: true })),
    ].flatMap(({ name, removed: isRemoved }) => {
      const importers = [...importersOf(graph, path, name)]
        .filter((importer) => !changedSet.has(importer))
        .toSorted((left, right) => left.localeCompare(right))
        .map((importer) => ({
          path: importer,
          test: isAttachablePath(importer),
        }));
      return importers.length === 0
        ? []
        : [{ name, removed: isRemoved, importers }];
    });
    if (exports.length > 0) impacts.push({ path, exports });
  }
  return {
    tooLarge: false,
    files: impacts,
    notAnalyzed,
    unresolvedIn: [...graph.unresolvedIn].toSorted((left, right) =>
      left.localeCompare(right),
    ),
  };
};

/**
 * For the range `readReadingOrder` reads, the exports the change touches and
 * the files outside the diff using them, across the workspace packages. Read
 * at `head`, plus the changed files at the merge base, to know what was
 * exported before. The commits are fetched by sha when the checkout lacks them.
 *
 * Never says zero when it does not know: a specifier resolving to no file of
 * the tree (a `paths` alias, a `types` pointing at a build output) is reported
 * as unresolved by package, and what is not TypeScript is `notAnalyzed`.
 */
export const readImpacts = async (
  request: ImpactsRequest,
): Promise<DiffImpactsResponse> => {
  const parser = createBindingsParser({ signal: request.signal });
  try {
    return await analyzeImpacts(request, parser);
  } finally {
    await parser.close();
  }
};
