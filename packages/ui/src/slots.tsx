import type {
  DiffRefusal,
  DiffWalkthroughResponse,
  PrStatus,
  PullRequestQuestion,
  PullRequestQuestionRequest,
  PullRequestRef,
} from "@reviewflow/sdk";
import type { Accent } from "alouette";
import type { ReactNode } from "react";
import { createContext, use } from "react";
import type { PullRequestShas } from "./dataSource.ts";

export interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  "aria-label": string;
  autoFocus?: boolean;
}

export interface WalkthroughWritingProps {
  pullRequest: PullRequestRef;
  /** the source's answer while a walkthrough is being written: `requestedAt` is set */
  response: DiffWalkthroughResponse;
  /** asks for one again; null when the source cannot */
  request: (() => Promise<void>) | null;
}

export interface QuestionWaitingProps {
  pullRequest: PullRequestRef;
  /** its `answer` is null */
  question: PullRequestQuestion;
}

export interface AskAgentProps {
  pullRequest: PullRequestRef;
  /** the range a question on the whole pull request is asked on */
  shas: PullRequestShas;
  /** in the order they were asked, those on lines included */
  questions: readonly PullRequestQuestion[];
  /** why the questions could not be read */
  error: string | null;
  ask: (question: PullRequestQuestionRequest) => Promise<void>;
}

export interface ReviewAsideProps {
  pullRequest: PullRequestRef;
  /** null when the source has no agent to ask */
  asking: AskAgentProps | null;
}

/**
 * What the host app may replace. Every slot has a default, so none is
 * required.
 */
export interface PullRequestSlots {
  /**
   * The editor of a comment, a description or a review body (the "Write" tab).
   * Defaults to the ui's own `MarkdownEditor` (a plain `TextArea` on native); an
   * app with another editor renders it here. The preview tab is always the screen's own renderer.
   */
  renderMarkdownEditor?: (props: MarkdownEditorProps) => ReactNode;
  /**
   * The action beside "this repository has no usable checkout", in the
   * attachment banner and in the refused diff: a button to the screen where the
   * checkout is configured, a clone when none is (`notConfigured`). Absent:
   * the message stands alone.
   */
  renderRepositoryAction?: (
    ownerRepo: string,
    reason: RepositoryRefusalReason,
  ) => ReactNode;
  /**
   * The status badge's accent, per status, over `prStatusAccents`: an app with
   * an accent of its own for one (a theme it generates beside alouette's, cast
   * to `Accent`) passes it here.
   */
  prStatusAccents?: Partial<Record<PrStatus, Accent | undefined>>;
  /**
   * What the diff's toolbar says while a walkthrough is being written: an app
   * that knows its writer (an agent's session) shows how far it is and where
   * to watch it, and offers to ask again once it stopped without one. Absent:
   * how long ago it was asked.
   */
  renderWalkthroughWriting?: (props: WalkthroughWritingProps) => ReactNode;
  /**
   * What stands under a question the agent has not answered: an app that knows
   * its agent's session shows how far it is and where to watch it. Absent: a
   * line saying the answer is awaited.
   */
  renderQuestionWaiting?: (props: QuestionWaitingProps) => ReactNode;
  /**
   * The Review toolbar's way to the questions asked to the agent: an app
   * showing them in a place of its own (`renderReviewAside`) renders what opens
   * it, and writes with `useQuestionDraft` there. Absent: a button and its dialog.
   */
  renderAskAgentButton?: (props: AskAgentProps) => ReactNode;
  /**
   * A column at the right of the diff, under the toolbar, that stays in sight
   * as the diff scrolls: it has the height left in the window, for the app to
   * fill and scroll inside, and the width the app gives it. Null leaves the
   * diff the whole width, without remounting it. Only asked for from the `wide`
   * breakpoint: under it there is no room beside a diff.
   */
  renderReviewAside?: (props: ReviewAsideProps) => ReactNode;
}

export type RepositoryRefusalReason = DiffRefusal["reason"];

const SlotsContext = createContext<PullRequestSlots>({});

export const PullRequestSlotsProvider = SlotsContext.Provider;

export const usePullRequestSlots = (): PullRequestSlots => use(SlotsContext);
