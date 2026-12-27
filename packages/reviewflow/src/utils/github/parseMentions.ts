const FENCE = /^\s*(`{3,}|~{3,})/;

/** an unclosed fence runs to the end, as on GitHub */
const removeFencedBlocks = (body: string): string => {
  const kept: string[] = [];
  let openFence: string | undefined;
  for (const line of body.split("\n")) {
    const fence = FENCE.exec(line)?.[1];
    if (openFence === undefined) {
      if (fence === undefined) kept.push(line);
      else openFence = fence;
    } else if (fence?.startsWith(openFence)) {
      openFence = undefined;
    }
  }
  return kept.join("\n");
};

/** a code span ends at the next run of as many backticks */
const removeCodeSpans = (line: string): string => {
  const parts = line.split(/(`+)/);
  const nextIndexByRun = new Map<string, number[]>();
  for (let index = parts.length - 2; index > 0; index -= 2) {
    const run = parts[index]!;
    const indexes = nextIndexByRun.get(run);
    if (indexes) indexes.push(index);
    else nextIndexByRun.set(run, [index]);
  }

  const kept: string[] = [];
  let index = 0;
  while (index < parts.length) {
    const part = parts[index]!;
    if (index % 2 === 0) {
      kept.push(part);
      index++;
      continue;
    }
    const indexes = nextIndexByRun.get(part)!;
    while (indexes.length > 0 && indexes.at(-1)! <= index) indexes.pop();
    const closingIndex = indexes.at(-1);
    kept.push(closingIndex === undefined ? part : " ");
    index = (closingIndex ?? index) + 1;
  }
  return kept.join("");
};

interface Delimiters {
  open: string;
  close: string;
}

const removeDelimited = (text: string, { open, close }: Delimiters): string => {
  const searched = text.toLowerCase();
  const kept: string[] = [];
  let position = 0;
  for (;;) {
    const start = searched.indexOf(open, position);
    const end =
      start === -1 ? -1 : searched.indexOf(close, start + open.length);
    if (end === -1) break;
    kept.push(text.slice(position, start));
    position = end + close.length;
  }
  kept.push(text.slice(position));
  return kept.join(" ");
};

const MENTION = /\B@(\w(?:[\w.-]*\w)?)/g;

/**
 * The logins mentioned outside of code and html comments. Anyone can comment:
 * every step reads the body once, whatever it holds.
 */
export const parseMentions = (body: string): readonly string[] => {
  const withoutCodeSpans = removeFencedBlocks(body)
    .split("\n")
    .map(removeCodeSpans)
    .join("\n");
  const withoutCode = removeDelimited(withoutCodeSpans, {
    open: "<code",
    close: "</code>",
  });
  const text = removeDelimited(withoutCode, { open: "<!--", close: "-->" });
  return [...text.matchAll(MENTION)].map((match) => match[1]!);
};
