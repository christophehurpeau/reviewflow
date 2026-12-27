import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";
import type {
  PullRequestDiffSide,
  PullRequestThread,
} from "../api/pullRequest.ts";
import type { PrState } from "../types/entities.ts";
import { exceedsTableBudget } from "./markdownTableBudget.ts";

const fenceOpen = /^( {0,3})(`{3,}(?!`)|~{3,}(?!~))(.*)$/;

const withoutIndent = (line: string, indent: number): string => {
  let index = 0;
  while (index < indent && line[index] === " ") index += 1;
  return line.slice(index);
};

/**
 * The ```` ```suggestion ```` fences of a comment's lines. Every fence is
 * walked, so a suggestion quoted inside another code block is not one. Like
 * CommonMark, a fence left open runs to the end of the comment. The markdown
 * parser cannot be read for these lines: it drops the difference between a
 * suggestion deleting the lines and one putting a blank line in their place.
 */
const readFencedSuggestions = (body: string): string[][] => {
  const lines = body.replaceAll("\r\n", "\n").split("\n");
  const suggestions: string[][] = [];
  let index = 0;
  while (index < lines.length) {
    const open = fenceOpen.exec(lines[index] ?? "");
    index += 1;
    if (open === null) continue;
    const [, indent = "", fence = "", info = ""] = open;
    if (fence.startsWith("`") && info.includes("`")) continue;
    const close = new RegExp(
      `^ {0,3}${fence[0] ?? ""}{${String(fence.length)},}[ \\t]*$`,
    );
    const content: string[] = [];
    while (index < lines.length && !close.test(lines[index] ?? "")) {
      content.push(withoutIndent(lines[index] ?? "", indent.length));
      index += 1;
    }
    index += 1;
    if (info.trim().split(/\s/)[0] === "suggestion") suggestions.push(content);
  }
  return suggestions;
};

const childBlocks = (node: BlockNode): BlockNode[] => {
  if (node.type === "list" || node.type === "footnotes") {
    return node.items.flatMap((item) => item.children);
  }
  if (
    node.type === "blockquote" ||
    node.type === "callout" ||
    node.type === "component"
  ) {
    return node.children;
  }
  return [];
};

const isSuggestion = (node: BlockNode): boolean =>
  node.type === "code" && node.lang === "suggestion";

const collectShownSuggestions = (nodes: BlockNode[]): string[][] =>
  nodes.flatMap((node) => {
    if (node.type === "code" && isSuggestion(node)) {
      return [node.value === "" ? [] : node.value.split("\n")];
    }
    return collectShownSuggestions(childBlocks(node));
  });

/**
 * What `MarkdownText` renders as suggested changes, from the same parser. It
 * falls back to plain text, showing none, when that parser throws or would
 * make too much of a table.
 */
const parseShown = (body: string): BlockNode[] => {
  if (!body.includes("suggestion") || exceedsTableBudget(body)) return [];
  try {
    return parseMarkdown(body, { allowHtml: true }).children;
  } catch {
    return [];
  }
};

/** elements closed where they open, holding text only */
const closedElement =
  /<([abi]|code|em|kbd|strong|sub|summary|sup)(?:\s+[a-z-]+="[^"<>]*")*\s*>[^<>]*<\/\1>/gi;
const maxClosedNesting = 10;
const anyTag = /<\/?([a-z][^\s/>]*)/gi;

/** left open, they still show the blocks that follow, once `details` is open */
const showingTags = new Set([
  "br",
  "center",
  "details",
  "div",
  "hr",
  "img",
  "p",
]);

const withoutClosedElements = (html: string): string => {
  let rest = html;
  for (let pass = 0; pass < maxClosedNesting; pass += 1) {
    const next = rest.replaceAll(closedElement, "");
    if (next === rest) break;
    rest = next;
  }
  return rest;
};

/**
 * Whether an html block may leave open a tag that hides what follows it: a
 * `<ul>` shows its `<li>` only, a `<script>` nothing. A tag written in a comment
 * or an attribute counts too, which refuses more than needed, never less.
 */
const mayHideWhatFollows = (html: string): boolean =>
  [...withoutClosedElements(html).matchAll(anyTag)].some(
    ([, tag = ""]) => !showingTags.has(tag.toLowerCase()),
  );

/** Whether a suggestion comes after an html block that may hide it. */
const mayHideSuggestion = (nodes: BlockNode[]): boolean => {
  let hiding = false;
  const visit = (node: BlockNode): boolean => {
    if (node.type === "html") hiding ||= mayHideWhatFollows(node.value);
    return (hiding && isSuggestion(node)) || childBlocks(node).some(visit);
  };
  return nodes.some(visit);
};

const sameLines = (a: string[][], b: string[][]): boolean =>
  a.length === b.length &&
  a.every(
    (lines, index) =>
      lines.length === b[index]?.length &&
      lines.every((line, lineIndex) => line === b[index]?.[lineIndex]),
  );

export interface CommentSuggestions {
  /** how many suggested changes the comment shows */
  shownCount: number;
  /**
   * Each suggestion as the lines it puts in place of the commented ones
   * (none: it deletes them). Null when they are not the ones the comment
   * shows: a fence hidden in HTML, or following a tag that may hide it, or
   * one nested in a quote or a list.
   */
  committable: string[][] | null;
}

export const parseSuggestions = (body: string): CommentSuggestions => {
  const blocks = parseShown(body);
  const shown = collectShownSuggestions(blocks);
  const fenced = readFencedSuggestions(body);
  return {
    shownCount: shown.length,
    committable:
      sameLines(shown, fenced) && !mayHideSuggestion(blocks) ? fenced : null,
  };
};

type SuggestionThread = Pick<
  PullRequestThread,
  | "diffHunk"
  | "line"
  | "originalLine"
  | "originalStartLine"
  | "side"
  | "startLine"
>;

const rangeLength = (
  start: number | null,
  end: number | null,
): number | null => {
  if (end === null) return null;
  return end - (start ?? end) + 1;
};

/**
 * The lines a suggestion of the thread replaces, read from the end of its
 * diff hunk, which GitHub cuts at the commented line. Null when the hunk
 * holds fewer of them than the range spans.
 */
export const suggestionOriginalLines = (
  thread: SuggestionThread,
): string[] | null => {
  const count =
    thread.line === null
      ? rangeLength(thread.originalStartLine, thread.originalLine)
      : rangeLength(thread.startLine, thread.line);
  if (count === null || count < 1) return null;
  const dropped = thread.side === "RIGHT" ? "-" : "+";
  const sideLines = thread.diffHunk
    .replaceAll("\r\n", "\n")
    .split("\n")
    .filter(
      (line) =>
        !line.startsWith("@@") &&
        !line.startsWith("\\") &&
        !line.startsWith(dropped),
    );
  if (sideLines.length < count) return null;
  return sideLines.slice(-count).map((line) => line.slice(1));
};

export interface SuggestionCommitFacts {
  state: PrState;
  viewerCanApplySuggestion: boolean;
  suggestions: CommentSuggestions;
  outdated: boolean;
  /** the line on the head; null once gone from the diff */
  line: number | null;
  side: PullRequestDiffSide;
  startSide: PullRequestDiffSide | null;
}

/**
 * Why a comment's suggestion cannot be committed, or null. The screen shows
 * it on the disabled button; the daemon refuses with it, from GitHub's
 * current state of the thread.
 */
export const suggestionCommitRefusal = ({
  state,
  viewerCanApplySuggestion,
  suggestions,
  outdated,
  line,
  side,
  startSide,
}: SuggestionCommitFacts): string | null => {
  if (state === "closed" || state === "merged") {
    return `The pull request is ${state}`;
  }
  if (!viewerCanApplySuggestion) {
    return "GitHub does not let you commit to this pull request's branch";
  }
  if (suggestions.committable === null) {
    return "What the comment would commit is not what it shows";
  }
  if (suggestions.shownCount === 0) return "The comment holds no suggestion";
  if (suggestions.shownCount > 1) {
    return "The comment holds more than one suggestion: GitHub commits one per comment";
  }
  if (outdated || line === null) {
    return "Outdated: the lines it replaces changed since";
  }
  if (side === "LEFT" || startSide === "LEFT") {
    return "It is on removed lines, which the branch no longer has";
  }
  return null;
};

export interface SuggestionRange {
  path: string;
  startLine: number | null;
  line: number;
}

/** GitHub takes one suggestion per line in a batch. */
export const suggestionRangesOverlap = (
  a: SuggestionRange,
  b: SuggestionRange,
): boolean =>
  a.path === b.path &&
  (a.startLine ?? a.line) <= b.line &&
  (b.startLine ?? b.line) <= a.line;
