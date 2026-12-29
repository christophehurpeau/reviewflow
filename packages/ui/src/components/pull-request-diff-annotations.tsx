import type {
  PullRequestDraftComment,
  PullRequestQuestion,
  PullRequestRef,
  PullRequestThread,
} from "@reviewflow/sdk";
import { pluralOf, suggestionOriginalLines } from "@reviewflow/sdk";
import {
  ActionButton,
  Badge,
  Button,
  DecisionBar,
  Text,
  Tooltip,
  View,
} from "alouette";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import {
  useDraftText,
  useHasDraftText,
} from "../services/PullRequestDraftsProvider.tsx";
import type { PendingComment } from "../services/PullRequestReviewDraftProvider.tsx";
import { errorToMessage } from "../services/errorToMessage.ts";
import { SuggestionOriginalContext } from "./markdown-suggestion.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { CommentCard } from "./pull-request-conversation-card.tsx";
import type { ConversationEditing } from "./pull-request-conversation-edit.tsx";
import { useSendEdit } from "./pull-request-conversation-edit.tsx";
import type { LineAnchor } from "./pull-request-diff-lines.ts";
import { suggestionBlock } from "./pull-request-diff-lines.ts";
import { PullRequestMarkdownInput } from "./pull-request-markdown-input.tsx";
import { QuestionCard } from "./pull-request-questions.tsx";
import { SuggestionActions } from "./pull-request-suggestion-actions.tsx";

export type AnnotationItem =
  | {
      kind: "composer";
      anchor: LineAnchor;
      suggestionLines: string[] | null;
      /** the lines commented, as the diff shows them */
      excerpt: string | null;
    }
  | { kind: "pending"; comment: PendingComment }
  | { kind: "question"; question: PullRequestQuestion }
  | { kind: "thread"; thread: PullRequestThread };

/** One diff line holds one slot, so everything anchored there shares an annotation. */
export interface AnnotationGroup {
  items: AnnotationItem[];
}

export interface ReviewDraftActions {
  hasPending: boolean;
  add: (comment: PullRequestDraftComment) => void;
  update: (key: string, body: string) => void;
  remove: (key: string) => void;
}

/**
 * Raised off the code on its own highlight ground, not the line's: a selected
 * line's tint would show through, and a hairline left it reading as code.
 */
function Frame({ children }: { children: ReactNode }): ReactNode {
  return (
    <View className="p-xs">
      <View className="min-w-0 gap-sm rounded-sm bg-highlight p-m shadow-s">
        {children}
      </View>
    </View>
  );
}

/** Who resolved the thread, as GitHub names them beside the fold. */
function ResolvedBy({ thread }: { thread: PullRequestThread }): ReactNode {
  if (thread.resolvedBy === null) return null;
  return (
    <Text className="text-sm text-muted">
      {`by ${thread.resolvedBy.login}`}
    </Text>
  );
}

interface ThreadAnnotationProps {
  thread: PullRequestThread;
  editing: ConversationEditing;
}

/** Resolved threads start folded, as on GitHub. */
export function ThreadAnnotation({
  thread,
  editing,
}: ThreadAnnotationProps): ReactNode {
  const onEdit = useSendEdit(editing);
  const [open, setOpen] = useState(!thread.resolved);
  // shared with the conversation tab's reply box of the same thread
  const reply = useDraftText(`reply:${thread.id}`);
  const first = thread.comments[0];
  const unlisted = thread.commentsTotal - thread.comments.length;
  const original = useMemo(() => suggestionOriginalLines(thread), [thread]);

  if (!open) {
    return (
      <Frame>
        <View className="flex-row flex-wrap items-center gap-xs">
          <Badge accent="success" size="sm">
            Resolved
          </Badge>
          <ResolvedBy thread={thread} />
          <Text className="text-sm text-muted">
            {`${thread.resolvedBy === null ? "" : "· "}${first?.author.login ?? "thread"}, ${pluralOf(thread.commentsTotal, "comment")}`}
          </Text>
          <Button
            size="sm"
            accent="neutral"
            variant="soft"
            text="Show"
            onPress={() => {
              setOpen(true);
            }}
          />
        </View>
      </Frame>
    );
  }

  return (
    <Frame>
      {thread.resolved ? (
        <View className="flex-row items-center gap-xs">
          <Badge accent="success" size="sm">
            Resolved
          </Badge>
          <ResolvedBy thread={thread} />
          <Button
            size="sm"
            accent="neutral"
            variant="soft"
            text="Hide"
            onPress={() => {
              setOpen(false);
            }}
          />
        </View>
      ) : null}
      <SuggestionOriginalContext value={original}>
        {thread.comments.map((comment) => (
          <CommentCard
            key={comment.id}
            bare
            editing={editing}
            author={comment.author}
            createdAt={comment.createdAt}
            lastEditedAt={comment.lastEditedAt}
            url={comment.url}
            body={comment.body}
            canEdit={comment.viewerCanUpdate}
            reactable={comment}
            toEdit={(body) => ({
              kind: "editComment",
              target: "reviewComment",
              databaseId: comment.databaseId,
              body,
            })}
            footer={<SuggestionActions thread={thread} comment={comment} />}
          />
        ))}
      </SuggestionOriginalContext>
      {unlisted > 0 ? (
        <Text className="text-xs text-muted">
          {`${pluralOf(unlisted, "more comment")} on GitHub`}
        </Text>
      ) : null}
      {thread.viewerCanReply && first !== undefined ? (
        <View className="gap-xs">
          <PullRequestMarkdownInput
            aria-label="Reply"
            value={reply.text}
            onChange={reply.setText}
          />
          <View className="flex-row flex-wrap items-center justify-end gap-xs">
            {thread.resolved && thread.viewerCanUnresolve ? (
              <Tooltip
                content="Open the thread again, here and on GitHub"
                render={(triggerProps) => (
                  <ActionButton
                    expectedDurationMs={1000}
                    {...triggerProps}
                    size="sm"
                    accent="neutral"
                    variant="soft"
                    text="Unresolve"
                    errorMessageVariant="flat"
                    errorToMessage={errorToMessage}
                    onPress={async () => {
                      await onEdit({
                        kind: "resolveThread",
                        threadId: thread.id,
                        resolved: false,
                      });
                    }}
                  />
                )}
              />
            ) : null}
            {!thread.resolved && thread.viewerCanResolve ? (
              <Tooltip
                content="Mark the thread done: it folds, here and on GitHub"
                render={(triggerProps) => (
                  <ActionButton
                    expectedDurationMs={1000}
                    {...triggerProps}
                    size="sm"
                    accent="neutral"
                    variant="soft"
                    text="Resolve"
                    errorMessageVariant="flat"
                    errorToMessage={errorToMessage}
                    onPress={async () => {
                      await onEdit({
                        kind: "resolveThread",
                        threadId: thread.id,
                        resolved: true,
                      });
                    }}
                  />
                )}
              />
            ) : null}
            <ActionButton
              expectedDurationMs={1000}
              size="sm"
              text="Reply"
              errorMessageVariant="flat"
              errorToMessage={errorToMessage}
              onPress={async () => {
                const sent = reply.text;
                if (sent.trim() === "") return;
                await onEdit({
                  kind: "reply",
                  inReplyTo: first.databaseId,
                  body: sent,
                });
                reply.discard(sent);
              }}
            />
          </View>
        </View>
      ) : null}
    </Frame>
  );
}

interface PendingAnnotationProps {
  comment: PendingComment;
  draft: ReviewDraftActions;
}

export function PendingAnnotation({
  comment,
  draft,
}: PendingAnnotationProps): ReactNode {
  const draftKey = `pending:${comment.key}`;
  const hasDraft = useHasDraftText(draftKey);
  const [editing, setEditing] = useState(hasDraft);
  const body = useDraftText(draftKey, comment.body);

  return (
    <Frame>
      <View className="flex-row flex-wrap items-center gap-xs">
        <Badge accent="warning" size="sm">
          Pending
        </Badge>
        <Text className="text-sm text-muted">sent with your review</Text>
      </View>
      {editing ? (
        <View className="gap-xs">
          <PullRequestMarkdownInput
            aria-label="Pending comment"
            value={body.text}
            onChange={body.setText}
          />
          <DecisionBar
            primary={
              <Button
                text="Save"
                onPress={() => {
                  if (body.text.trim() === "") return;
                  draft.update(comment.key, body.text);
                  body.discard();
                  setEditing(false);
                }}
              />
            }
            onDismiss={() => {
              body.discard();
              setEditing(false);
            }}
          />
        </View>
      ) : (
        <>
          <MarkdownText github text={comment.body} />
          <View className="flex-row gap-xs">
            <Button
              size="sm"
              accent="neutral"
              text="Edit"
              onPress={() => {
                setEditing(true);
              }}
            />
            <Button
              size="sm"
              accent="danger"
              variant="soft"
              text="Delete"
              onPress={() => {
                draft.remove(comment.key);
              }}
            />
          </View>
        </>
      )}
    </Frame>
  );
}

interface QuestionAnnotationProps {
  pullRequest: PullRequestRef;
  question: PullRequestQuestion;
}

export function QuestionAnnotation({
  pullRequest,
  question,
}: QuestionAnnotationProps): ReactNode {
  return (
    <Frame>
      <QuestionCard pullRequest={pullRequest} question={question} />
    </Frame>
  );
}

interface ComposerAnnotationProps {
  anchor: LineAnchor;
  suggestionLines: string[] | null;
  commitId: string;
  /**
   * null on a single commit's diff: a review is sent on the pull request's
   * head, so a comment anchored on another commit goes out alone.
   */
  draft: ReviewDraftActions | null;
  /** null: no agent to ask */
  onAsk: ((text: string) => Promise<void>) | null;
  editing: ConversationEditing;
  onClose: () => void;
}

export function ComposerAnnotation({
  anchor,
  suggestionLines,
  commitId,
  draft,
  onAsk,
  editing,
  onClose,
}: ComposerAnnotationProps): ReactNode {
  const onEdit = useSendEdit(editing);
  const body = useDraftText(
    `inline:${commitId}:${anchor.path}:${anchor.side}:${String(anchor.startLine ?? "")}-${String(anchor.line)}`,
  );
  const close = (): void => {
    body.discard();
    onClose();
  };
  const range =
    anchor.startLine === null
      ? `line ${String(anchor.line)}`
      : `lines ${String(anchor.startLine)} to ${String(anchor.line)}`;
  const comment = {
    path: anchor.path,
    side: anchor.side,
    line: anchor.line,
    startLine: anchor.startLine,
    startSide: anchor.startSide,
    body: body.text,
  };

  return (
    <Frame>
      <Text className="text-sm text-muted">{`Comment on ${range}`}</Text>
      <PullRequestMarkdownInput
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the composer is opened by pressing a line, the reader expects to type
        autoFocus
        aria-label="Comment"
        value={body.text}
        onChange={body.setText}
      />
      <View className="flex-row flex-wrap items-center gap-xs">
        {suggestionLines === null ? null : (
          <Tooltip
            content="Insert the selected lines as a suggested change, which can then be committed to the branch, from here or GitHub"
            render={(triggerProps) => (
              <Button
                {...triggerProps}
                size="sm"
                accent="neutral"
                text="Suggestion"
                onPress={() => {
                  body.setText(
                    `${body.text}${body.text === "" ? "" : "\n"}${suggestionBlock(suggestionLines)}`,
                  );
                }}
              />
            )}
          />
        )}
        {onAsk === null ? null : (
          <Tooltip
            content="Ask the agent about these lines: nothing is sent to GitHub, and the answer comes here"
            render={(triggerProps) => (
              <ActionButton
                expectedDurationMs={1000}
                {...triggerProps}
                size="sm"
                accent="info"
                text="Ask the agent"
                errorMessageVariant="flat"
                errorToMessage={errorToMessage}
                onPress={async () => {
                  const asked = body.text;
                  if (asked.trim() === "") return;
                  await onAsk(asked);
                  body.discard(asked);
                  onClose();
                }}
              />
            )}
          />
        )}
        <DecisionBar
          className="ml-auto w-auto"
          alternative={
            draft === null ? undefined : (
              <Tooltip
                content="Keep the comment pending: it is sent with your review, from Review changes"
                render={(triggerProps) => (
                  <Button
                    {...triggerProps}
                    accent="neutral"
                    text={
                      draft.hasPending ? "Add review comment" : "Start a review"
                    }
                    onPress={() => {
                      if (body.text.trim() === "") return;
                      draft.add(comment);
                      close();
                    }}
                  />
                )}
              />
            )
          }
          primary={
            <Tooltip
              content="Post this comment now, on its own, outside any review"
              render={(triggerProps) => (
                <ActionButton
                  expectedDurationMs={1000}
                  {...triggerProps}
                  text="Add single comment"
                  errorMessageVariant="flat"
                  errorToMessage={errorToMessage}
                  onPress={async () => {
                    if (comment.body.trim() === "") return;
                    await onEdit({ kind: "inlineComment", commitId, comment });
                    body.discard(comment.body);
                    onClose();
                  }}
                />
              )}
            />
          }
          onDismiss={close}
        />
      </View>
    </Frame>
  );
}
