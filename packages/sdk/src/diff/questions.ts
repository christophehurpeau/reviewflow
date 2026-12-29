import type { PullRequestDiffSide } from "../api/pullRequest.ts";

/** The lines of the diff a question is about. */
export interface PullRequestQuestionAnchor {
  path: string;
  side: PullRequestDiffSide;
  line: number;
  /** the first line of a range; null for one line */
  startLine: number | null;
  startSide: PullRequestDiffSide | null;
  /** those lines as the diff showed them; null when it did not carry them all */
  excerpt: string | null;
}

/**
 * What the reader asks an agent about a pull request. Never sent to GitHub:
 * the app that takes it hands it to its agent and keeps the answer.
 */
export interface PullRequestQuestionRequest {
  /** the range on screen when it was asked, which the anchor's lines belong to */
  head: string;
  base: string;
  /** null: on the pull request as a whole */
  anchor: PullRequestQuestionAnchor | null;
  /** markdown */
  text: string;
}

export interface PullRequestQuestionAnswer {
  /** markdown */
  text: string;
  /** ISO 8601 */
  answeredAt: string;
}

export interface PullRequestQuestion extends PullRequestQuestionRequest {
  id: string;
  /** ISO 8601 */
  askedAt: string;
  /** null until the agent answered */
  answer: PullRequestQuestionAnswer | null;
}

export interface PullRequestQuestionsResponse {
  /** in the order they were asked */
  questions: PullRequestQuestion[];
}

/** `path:12`, or `path:10-12` for a range on one side. */
export const questionLocation = ({
  path,
  side,
  line,
  startLine,
  startSide,
}: Omit<PullRequestQuestionAnchor, "excerpt">): string =>
  startLine === null || startSide !== side
    ? `${path}:${String(line)}`
    : `${path}:${String(startLine)}-${String(line)}`;

interface ShownRange {
  head: string;
  base: string;
}

/**
 * Whether the question's lines name the same code on `shown`: the new side's
 * are the head's, the old side's depend on the base too.
 */
export const isQuestionOnRange = (
  { head, base, anchor }: PullRequestQuestionRequest,
  shown: ShownRange,
): boolean =>
  anchor !== null &&
  head === shown.head &&
  (base === shown.base ||
    (anchor.side === "RIGHT" && anchor.startSide !== "LEFT"));
