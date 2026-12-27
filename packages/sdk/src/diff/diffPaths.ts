const cEscapes: Record<string, number> = {
  a: 7,
  b: 8,
  f: 12,
  n: 10,
  r: 13,
  t: 9,
  v: 11,
  '"': 34,
  "\\": 92,
};

/** git quotes a name holding a quote, a backslash or a control character C-style, bytes in octal */
const unquoteGitPath = (quoted: string): string => {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let index = 1; index < quoted.length - 1; index++) {
    const char = String.fromCodePoint(quoted.codePointAt(index)!);
    if (char !== "\\") {
      bytes.push(...encoder.encode(char));
      index += char.length - 1;
      continue;
    }
    const next = quoted[index + 1] ?? "";
    const octal = /^[0-7]{3}/.exec(quoted.slice(index + 1));
    if (octal) {
      bytes.push(Number.parseInt(octal[0], 8));
      index += 3;
    } else {
      bytes.push(cEscapes[next] ?? next.codePointAt(0) ?? 0);
      index += 1;
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
};

/**
 * A `---`/`+++` name: git ends one holding a space with a tab, and quotes one
 * holding special characters; `prefix` is `a/` or `b/`.
 */
const unquoted = (name: string): string =>
  name.length > 1 && name.startsWith('"') && name.endsWith('"')
    ? unquoteGitPath(name)
    : name;

const headerName = (raw: string, prefix: string): string | null => {
  const name = unquoted(raw.endsWith("\t") ? raw.slice(0, -1) : raw);
  return name.startsWith(prefix) ? name.slice(prefix.length) : null;
};

/**
 * The blocks of a unified diff, one per file, each from its `diff --git` line.
 * Lines end at `\n` only, as git writes them: a carriage return or a U+2028 in
 * a file's content starts none.
 */
export const patchBlocks = (patch: string): string[] =>
  patch
    .split(/(?<=^|\n)(?=diff --git )/u)
    .filter((block) => block.startsWith("diff --git "));

/** The lines git writes about the file, before its first hunk. */
export const blockHeaderLines = (block: string): string[] => {
  const firstHunk = block.indexOf("\n@@");
  return (firstHunk === -1 ? block : block.slice(0, firstHunk)).split("\n");
};

const valueOfLine = (lines: readonly string[], prefix: string): string | null =>
  lines.find((line) => line.startsWith(prefix))?.slice(prefix.length) ?? null;

/** `a/<path> b/<path>`, which a path holding ` b/` leaves no other way to split */
const samePathOf = (names: string): string | null => {
  const half = (names.length - 1) / 2;
  if (!Number.isInteger(half) || names[half] !== " ") return null;
  const before = headerName(names.slice(0, half), "a/");
  const after = headerName(names.slice(half + 1), "b/");
  return before === after ? after : null;
};

/**
 * The file a block of a unified diff names after the change: `+++ b/…`, or
 * `--- a/…` for a deletion, or the header's second half for a binary file or a
 * pure rename, which carry no `+++` line.
 */
export const pathOfBlock = (block: string): string | null => {
  const lines = blockHeaderLines(block);
  const added = valueOfLine(lines, "+++ ");
  const addedName = added === null ? null : headerName(added, "b/");
  if (addedName !== null) return addedName;
  const removed = valueOfLine(lines, "--- ");
  const removedName = removed === null ? null : headerName(removed, "a/");
  if (removedName !== null) return removedName;
  const renamed = valueOfLine(lines, "rename to ");
  if (renamed !== null) return unquoted(renamed);
  const names = valueOfLine(lines, "diff --git ") ?? "";
  const samePath = samePathOf(names);
  if (samePath !== null) return samePath;
  const quotedSeparator = names.lastIndexOf(' "b/');
  if (quotedSeparator !== -1) {
    return headerName(names.slice(quotedSeparator + 1), "b/");
  }
  const separator = names.lastIndexOf(" b/");
  return separator === -1 ? null : names.slice(separator + 3);
};

/** Each path once: a file changed into a symlink has two blocks. */
export const diffPaths = (patch: string): string[] => [
  ...new Set(
    patchBlocks(patch)
      .map(pathOfBlock)
      .filter((path) => path !== null),
  ),
];
