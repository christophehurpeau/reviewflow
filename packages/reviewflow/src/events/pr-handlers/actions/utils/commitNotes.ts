const countBackticks = (text: string): number => {
  let count = 0;
  while (text[count] === "`") count += 1;
  return count;
};

const longestBacktickRun = (text: string): number =>
  Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));

/**
 * A code span, whose fence no backtick of the text can close: the commit of
 * anyone cannot mention people nor show links or images in the bot's comment.
 */
const toCodeSpan = (text: string): string => {
  const fence = "`".repeat(longestBacktickRun(text) + 1);
  return `${fence} ${text} ${fence}`;
};

const readCodeSpan = (text: string): string => {
  const fenceLength = countBackticks(text);
  const fence = "`".repeat(fenceLength);
  return fenceLength > 0 &&
    text.startsWith(`${fence} `) &&
    text.endsWith(` ${fence}`) &&
    text.length > 2 * fenceLength + 2
    ? text.slice(fenceLength + 1, -fenceLength - 1)
    : text;
};

/** on one line, so that a note cannot start a heading or an option line */
export const formatCommitNote = (text: string, sha: string): string =>
  `- ${toCodeSpan(text.trim().replaceAll(/\s+/g, " "))} (${sha})`;

/** the text of a line written by `formatCommitNote`, any other line as it is */
export const readCommitNote = (line: string): string => {
  const shaStart = line.lastIndexOf("(");
  const isNote =
    line.startsWith("- ") &&
    line.endsWith(")") &&
    line.indexOf(")", shaStart) === line.length - 1;
  return isNote && shaStart > 0
    ? readCodeSpan(line.slice(2, shaStart).trimEnd())
    : line;
};
