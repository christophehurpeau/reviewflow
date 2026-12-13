import type {
  PullRequestDetailResponse,
  PullRequestEdit,
  PullRequestReviewEvent,
} from "@reviewflow/sdk";
import { verdictRefusal } from "@reviewflow/sdk";
import type { Accent, AccentOrNeutral, ButtonState } from "alouette";
import {
  ActionButton,
  Button,
  Code,
  ErrorMessage,
  IconButton,
  MenuItem,
  Modal,
  Radio,
  RadioGroup,
  Text,
  View,
} from "alouette";
import { XRegularIcon } from "alouette-icons/phosphor-icons/X";
import type { ReactNode } from "react";
import { useState } from "react";
import { useReviewflowPrRead } from "../dataSource.ts";
import {
  useDraftText,
  usePullRequestDrafts,
} from "../services/PullRequestDraftsProvider.tsx";
import { usePullRequestReviewDraft } from "../services/PullRequestReviewDraftProvider.tsx";
import { errorToMessage } from "../services/errorToMessage.ts";
import {
  approvalAutoMergeCommitMessage,
  enableAutoMergeBeforeApproval,
} from "./auto-merge-offer.ts";
import { MenuSplitButton } from "./menu-split-button.tsx";
import { PullRequestMarkdownInput } from "./pull-request-markdown-input.tsx";

export interface PullRequestActionProps {
  detail: PullRequestDetailResponse;
  /** sends one edit, then reads the pull request again */
  onEdit: (edit: PullRequestEdit) => Promise<void>;
}

const isReviewEvent = (value: string): value is PullRequestReviewEvent =>
  value === "comment" || value === "approve" || value === "requestChanges";

const firstLine = (body: string): string => body.split("\n")[0] ?? "";

/** What GitHub would refuse, said before the press rather than after. */
const submitBlocker = (
  event: PullRequestReviewEvent,
  body: string,
  commentCount: number,
): string | null => {
  const empty = body.trim() === "";
  if (event === "requestChanges" && empty) {
    return "Requesting changes needs a summary.";
  }
  if (event === "comment" && empty && commentCount === 0) {
    return "A comment review needs a summary or at least one inline comment.";
  }
  return null;
};

/** Why Approve cannot skip the dialog: what is pending goes with the review. */
const quickApproveBlocker = ({
  stateRefusal,
  headMoved,
  body,
  commentCount,
}: {
  stateRefusal: string | null;
  headMoved: boolean;
  body: string;
  commentCount: number;
}): string | null => {
  if (stateRefusal !== null) return stateRefusal;
  if (headMoved) {
    return "New commits were pushed since this review started: approve from the latest changes.";
  }
  if (commentCount > 0 || body.trim() !== "") {
    return "Pending comments and the summary are sent from Review changes.";
  }
  return null;
};

const settledDisplayDurationMs = 4000;

interface CommentOnlyReasonProps {
  stateRefusal: string | null;
  headMoved: boolean;
  /** the diff shows a range the pull request has left, and can show the latest */
  following: boolean;
}

function CommentOnlyReason({
  stateRefusal,
  headMoved,
  following,
}: CommentOnlyReasonProps): ReactNode {
  if (stateRefusal !== null) {
    return <Text className="text-sm text-muted">{stateRefusal}</Text>;
  }
  if (!headMoved) return null;
  if (following) {
    return (
      <Text className="text-sm text-muted">
        New commits were pushed since this diff was shown: this review can only
        comment. Show the latest changes to approve or request changes.
      </Text>
    );
  }
  return (
    <Text className="text-sm text-muted">
      New commits were pushed since this review started: it can only comment.
      Approve or request changes once it is sent, on the latest version.
    </Text>
  );
}

interface ReviewButtonGroupProps {
  label: string;
  accent: AccentOrNeutral;
  /** why Approve cannot be sent from the menu; null: it can */
  approveBlocker: string | null;
  onReview: () => void;
  onApprove: () => Promise<void>;
}

/**
 * The approval's pending, success and failure states show on the main button,
 * since the menu closes on the press.
 */
function ReviewButtonGroup({
  label,
  accent,
  approveBlocker,
  onReview,
  onApprove,
}: ReviewButtonGroupProps): ReactNode {
  const [approveState, setApproveState] = useState<ButtonState | undefined>(
    undefined,
  );
  const [approveError, setApproveError] = useState<unknown>(null);

  const settle = (state: ButtonState): void => {
    setApproveState(state);
    setTimeout(() => {
      setApproveState(undefined);
    }, settledDisplayDurationMs);
  };

  const approve = (): void => {
    setApproveError(null);
    setApproveState("loading");
    onApprove().then(
      () => {
        settle("success");
      },
      (error: unknown) => {
        setApproveError(error);
        settle("failed");
      },
    );
  };

  return (
    <View className="shrink gap-xs">
      <MenuSplitButton
        text={label}
        menuLabel="Review actions"
        accent={accent}
        state={approveState}
        expectedDurationMs={1000}
        onPress={onReview}
      >
        <MenuItem
          label="Approve now"
          accent="success"
          description={approveBlocker ?? undefined}
          disabled={approveBlocker !== null}
          onPress={approve}
        />
      </MenuSplitButton>
      {approveError === null ? null : (
        <ErrorMessage
          size="sm"
          dismissIconAriaLabel="Dismiss the error"
          onDismiss={() => {
            setApproveError(null);
          }}
        >
          {errorToMessage(approveError)}
        </ErrorMessage>
      )}
    </View>
  );
}

/** undefined: a comment carries no verdict, so the dialog stays neutral */
function verdictAccent(event: PullRequestReviewEvent): Accent | undefined {
  if (event === "approve") return "success";
  if (event === "requestChanges") return "danger";
  return undefined;
}

/**
 * "Review changes", ending the Review tab's sticky toolbar: the verdict, a
 * summary and the inline comments the diff collected, sent as one review.
 * Brand while comments are pending, so an unsent review is not forgotten; the
 * dialog takes the verdict's color. Never offered to the author,
 * whom GitHub lets comment but not review. A review
 * pinned to a head since replaced only comments: a verdict is given on the
 * code as it stands, which the server checks too. So does a review of a
 * closed or merged pull request, as on GitHub's web ui. Approving a bot's pull
 * request waiting on reviewflow's automerge label enables GitHub's auto-merge
 * in the reviewer's name first. Its caret approves without the dialog when
 * nothing is pending.
 */
export function PullRequestReviewButton({
  detail,
  onEdit,
}: PullRequestActionProps): ReactNode {
  const { pullRequest } = detail;
  const { comments, remove, clear, shas, latest, follow } =
    usePullRequestReviewDraft();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<PullRequestReviewEvent>("comment");
  const drafts = usePullRequestDrafts();
  const summary = useDraftText("review:body");
  const body = summary.text;
  const headMoved =
    shas !== null && latest !== null && shas.head !== latest.head;
  const stateRefusal = verdictRefusal(pullRequest.state);
  const commentOnly = headMoved || stateRefusal !== null;
  const event = commentOnly ? "comment" : chosen;
  const blocker = submitBlocker(event, body, comments.length);
  const accent = verdictAccent(event);
  const reviewflowPr = useReviewflowPrRead(pullRequest)?.value?.pr ?? null;
  const approvalCommitMessage = approvalAutoMergeCommitMessage({
    pullRequest,
    reviewflowPr,
  });
  const autoMergeCommitMessage =
    event === "approve" ? approvalCommitMessage : null;
  const approveBlocker = quickApproveBlocker({
    stateRefusal,
    headMoved,
    body,
    commentCount: comments.length,
  });

  const sendReview = async (review: {
    event: PullRequestReviewEvent;
    body: string;
    commitId: string;
  }): Promise<void> => {
    if (review.event === "approve" && approvalCommitMessage !== null) {
      await enableAutoMergeBeforeApproval({
        commitMessage: approvalCommitMessage,
        expectedHeadSha: review.commitId,
        onEdit,
      });
    }
    await onEdit({
      kind: "review",
      ...review,
      comments: comments.map(({ key: _key, ...comment }) => comment),
    });
  };

  return (
    <>
      <ReviewButtonGroup
        label={
          comments.length === 0
            ? "Review changes"
            : `Review changes (${String(comments.length)})`
        }
        accent={comments.length === 0 ? "neutral" : "brand"}
        approveBlocker={approveBlocker}
        onReview={() => {
          setOpen(true);
        }}
        onApprove={() =>
          sendReview({
            event: "approve",
            body: "",
            commitId: shas?.head ?? pullRequest.headSha,
          })
        }
      />
      <Modal
        visible={open}
        title="Review changes"
        size="lg"
        accent={accent}
        footer={
          <>
            <Button
              text="Cancel"
              accent="neutral"
              variant="soft"
              onPress={() => {
                setOpen(false);
              }}
            />
            <ActionButton
              expectedDurationMs={1000}
              text="Submit review"
              accent={accent ?? "neutral"}
              variant={accent === undefined ? "filled" : "tonal"}
              disabledReason={blocker}
              errorMessageVariant="flat"
              errorToMessage={errorToMessage}
              onPress={async () => {
                await sendReview({
                  event,
                  body,
                  commitId: shas?.head ?? pullRequest.headSha,
                });
                clear();
                summary.discard(body);
                setChosen("comment");
                setOpen(false);
              }}
            />
          </>
        }
        onClose={() => {
          setOpen(false);
        }}
      >
        <View className="gap-m">
          <PullRequestMarkdownInput
            aria-label="Review summary"
            value={body}
            onChange={summary.setText}
          />
          <RadioGroup
            aria-label="Verdict"
            className="self-stretch"
            value={event}
            onValueChange={(next) => {
              if (isReviewEvent(next)) setChosen(next);
            }}
          >
            <Radio value="comment" label="Comment" />
            <Radio value="approve" label="Approve" disabled={commentOnly} />
            <Radio
              value="requestChanges"
              label="Request changes"
              disabled={commentOnly}
            />
          </RadioGroup>
          <CommentOnlyReason
            stateRefusal={stateRefusal}
            headMoved={headMoved}
            following={follow !== null}
          />
          {blocker === null ? null : (
            <Text className="text-sm text-muted">{blocker}</Text>
          )}
          {autoMergeCommitMessage === null ? null : (
            <Text className="text-sm text-muted">
              {`Approving first enables GitHub's auto-merge in your name, squashing into "${autoMergeCommitMessage.title}": GitHub merges once nothing blocks.`}
            </Text>
          )}
          <View className="gap-xs">
            <Text className="font-body-bold text-sm">
              {`Inline comments (${String(comments.length)})`}
            </Text>
            {comments.length === 0 ? (
              <Text className="text-sm text-muted">
                None. Add them from the diff lines.
              </Text>
            ) : (
              comments.map((comment) => (
                <View
                  key={comment.key}
                  className="flex-row items-center gap-xs"
                >
                  <Code className="text-sm">{`${comment.path}:${String(comment.line)}`}</Code>
                  <Text className="min-w-0 flex-1 text-sm" numberOfLines={1}>
                    {firstLine(comment.body)}
                  </Text>
                  <IconButton
                    icon={<XRegularIcon />}
                    aria-label={`Remove the comment on ${comment.path}:${String(comment.line)}`}
                    variant="soft"
                    size="sm"
                    onPress={() => {
                      remove(comment.key);
                    }}
                  />
                </View>
              ))
            )}
          </View>
          <Text className="text-xs text-muted">
            {drafts === null
              ? "Pending comments live in memory until the review is sent: reloading or leaving this pull request drops them."
              : `Pending comments and the summary are kept on this device until the review is sent, for ${String(drafts.retentionDays)} days after their last change.`}
          </Text>
        </View>
      </Modal>
    </>
  );
}
