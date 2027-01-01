/**
 * The update feeds written by electron-builder (`latest*.yml`), read without a
 * yaml library: the job which publishes them can write to the repository and
 * installs no npm package. Whatever is not of their known shape is refused.
 */

type Scalar = boolean | number | string;

export interface FeedFile {
  url: string;
  sha512: string;
  size: number;
  [key: string]: Scalar;
}

export interface UpdateFeed {
  version: string;
  releaseDate: string;
  files: FeedFile[];
}

// what js-yaml reads as something else than the text itself
const notPlainTextPattern = /^[!"%&'*>@[\]`{|}]|: | #|^(?:~|null)$/;

const parseScalar = (text: string): Scalar => {
  if (text === "true" || text === "false") return text === "true";
  if (/^\d+$/.test(text)) return Number(text);
  const quoted = /^'((?:[^']|'')*)'$/.exec(text)?.[1];
  if (quoted !== undefined) return quoted.replaceAll("''", "'");
  if (text === "" || notPlainTextPattern.test(text)) {
    throw new Error(`Unsupported value in an update feed: ${text}`);
  }
  return text;
};

const fieldPattern = /^( {2}- | {4})?(\w+):(?: (.*))?$/;
const legacyKeys = new Set(["path", "sha512"]);

export const parseUpdateFeed = (content: string): UpdateFeed => {
  const root: Record<string, Scalar> = {};
  const files: Record<string, Scalar>[] = [];
  let inFiles = false;

  for (const line of content.split(/\r?\n/)) {
    if (line === "") continue;
    const [, indent = "", key, text = ""] = fieldPattern.exec(line) ?? [];
    if (!key) {
      throw new Error(`Unsupported line in an update feed: ${line}`);
    }
    if (indent === "") {
      inFiles = key === "files" && text === "";
      if (!inFiles) root[key] = parseScalar(text);
      continue;
    }
    if (!inFiles) {
      throw new Error(`Unsupported line in an update feed: ${line}`);
    }
    if (indent === "  - ") files.push({});
    const file = files.at(-1);
    if (!file) throw new Error(`Unsupported line in an update feed: ${line}`);
    file[key] = parseScalar(text);
  }

  const { version, releaseDate, ...others } = root;
  const unknownKeys = Object.keys(others).filter((key) => !legacyKeys.has(key));
  if (unknownKeys.length > 0) {
    throw new Error(
      `Unknown keys in an update feed: ${unknownKeys.join(", ")}`,
    );
  }
  if (typeof version !== "string" || typeof releaseDate !== "string") {
    throw new TypeError("An update feed has no version or releaseDate");
  }
  return {
    version,
    releaseDate,
    files: files.map((file) => {
      const { url, sha512, size } = file;
      if (
        typeof url !== "string" ||
        typeof sha512 !== "string" ||
        typeof size !== "number"
      ) {
        throw new TypeError(
          "A file of an update feed has no url, sha512 or size",
        );
      }
      return { ...file, url, sha512, size };
    }),
  };
};

/** One feed from those of several builds: one per arch of macOS. */
export const mergeUpdateFeeds = (feeds: UpdateFeed[]): UpdateFeed => {
  const [first, ...others] = feeds;
  if (!first) throw new Error("No update feed to merge");
  const files = new Map<string, FeedFile>();
  for (const feed of [first, ...others]) {
    if (feed.version !== first.version) {
      throw new Error(
        `Update feeds of two versions: ${first.version} and ${feed.version}`,
      );
    }
    for (const file of feed.files) {
      const known = files.get(file.url);
      if (known && known.sha512 !== file.sha512) {
        throw new Error(`Two builds of ${file.url} in the update feeds`);
      }
      files.set(file.url, file);
    }
  }
  return { ...first, files: [...files.values()] };
};

/** Quotes every text, so that none is read as a number or a date. */
export const formatUpdateFeed = ({
  version,
  releaseDate,
  files,
}: UpdateFeed): string =>
  [
    `version: ${JSON.stringify(version)}`,
    "files:",
    ...files.flatMap((file) =>
      Object.entries(file).map(
        ([key, value], index) =>
          `${index === 0 ? "  - " : "    "}${key}: ${JSON.stringify(value)}`,
      ),
    ),
    `releaseDate: ${JSON.stringify(releaseDate)}`,
    "",
  ].join("\n");
