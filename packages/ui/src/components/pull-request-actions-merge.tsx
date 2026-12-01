import type {
  PullRequestCommittingMergeMethod,
  PullRequestDetail,
  PullRequestMergeCommitMessage,
  PullRequestMergeMethod,
  PullRequestMergeState,
  ReviewflowPrDetail,
} from "@reviewflow/sdk";
import {
  ActionButton,
  Button,
  FormItem,
  InputText,
  QuestionAlertDialog,
  SplitButton,
  SplitButtonOption,
  Text,
  TextArea,
  View,
} from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { useReviewflowPrRead } from "../dataSource.ts";
import { errorToMessage } from "../services/errorToMessage.ts";
import { autoMergeOffer } from "./auto-merge-offer.ts";
import { blockedMergeReason } from "./merge-blockers.ts";
import type { PullRequestActionProps } from "./pull-request-actions-review.tsx";
import {
  AutoMergeStatus,
  EnableAutoMergeButton,
} from "./pull-request-auto-merge.tsx";

const isMergeMethod = (value: string): value is PullRequestMergeMethod =>
  value === "merge" || value === "squash" || value === "rebase";

const mergeMethodLabel = (method: PullRequestMergeMethod): string => {
  if (method === "squash") return "Squash and merge";
  if (method === "rebase") return "Rebase and merge";
  return "Create a merge commit";
};

/** null: GitHub would take the merge. `unstable` is non-required checks failing. */
const mergeBlockReason = (
  state: Exclude<PullRequestMergeState, "blocked">,
): string | null => {
  switch (state) {
    case "clean":
    case "hasHooks":
    case "unstable":
      return null;
    case "behind":
      return "The branch is behind its base: update it first.";
    case "dirty":
      return "The branch has conflicts that must be resolved.";
    case "draft":
      return "A draft cannot be merged.";
    case "unknown":
      return "GitHub is still computing mergeability: refresh in a moment.";
    default: {
      const unhandled: never = state;
      return unhandled;
    }
  }
};

interface MergeButtonProps {
  mergeMethods: readonly PullRequestMergeMethod[];
  method: PullRequestMergeMethod | undefined;
  blockReason: string | null;
  onMethodChange: (method: PullRequestMergeMethod) => void;
  onPress: () => void;
}

/**
 * A blocked merge is a plain `Button`, whatever the methods: `SplitButton` has
 * no `disabledReason`, and its caret is disabled with it anyway.
 */
function MergeButton({
  mergeMethods,
  method,
  blockReason,
  onMethodChange,
  onPress,
}: MergeButtonProps): ReactNode {
  if (method === undefined || mergeMethods.length < 2 || blockReason !== null) {
    return (
      <Button
        text={method === undefined ? "Merge" : mergeMethodLabel(method)}
        accent="success"
        variant="tonal"
        size="sm"
        disabledReason={blockReason}
        onPress={onPress}
      />
    );
  }

  return (
    <SplitButton
      menuLabel="Merge method"
      value={method}
      accent="success"
      variant="tonal"
      size="sm"
      onValueChange={(next) => {
        if (isMergeMethod(next)) onMethodChange(next);
      }}
      onPress={onPress}
    >
      {mergeMethods.includes("merge") ? (
        <SplitButtonOption value="merge" label={mergeMethodLabel("merge")} />
      ) : null}
      {mergeMethods.includes("squash") ? (
        <SplitButtonOption value="squash" label={mergeMethodLabel("squash")} />
      ) : null}
      {mergeMethods.includes("rebase") ? (
        <SplitButtonOption value="rebase" label={mergeMethodLabel("rebase")} />
      ) : null}
    </SplitButton>
  );
}

const pullRequestBlockReason = (
  pullRequest: PullRequestDetail,
  reviewflowPr: ReviewflowPrDetail | null,
): string | null => {
  if (pullRequest.mergeMethods.length === 0) {
    return "The repository allows no merge method.";
  }
  if (pullRequest.mergeState === "blocked") {
    return blockedMergeReason({ pullRequest, reviewflowPr });
  }
  return mergeBlockReason(pullRequest.mergeState);
};

/**
 * GitHub's merge box, the part read rather than pressed, for the Status: why
 * the merge is refused, and Update branch when the base moved. `blocked` is
 * left out: the checks and conversations listed beside it are the reason.
 */
export function PullRequestMergeStatus({
  detail,
  onEdit,
}: PullRequestActionProps): ReactNode {
  const { pullRequest } = detail;
  if (pullRequest.state !== "open") return null;

  const blockReason =
    pullRequest.mergeState === "blocked"
      ? null
      : pullRequestBlockReason(pullRequest, null);
  const unstable = pullRequest.mergeState === "unstable";
  const canUpdateBranch =
    pullRequest.viewerCanUpdateBranch || pullRequest.mergeState === "behind";
  if (blockReason === null && !unstable && !canUpdateBranch) return null;

  return (
    <View className="items-start gap-xs">
      {blockReason === null ? null : (
        <Text className="text-xs text-muted">{blockReason}</Text>
      )}
      {unstable ? (
        <Text className="text-xs text-muted">
          Some checks that are not required are failing.
        </Text>
      ) : null}
      {canUpdateBranch ? (
        <ActionButton
          expectedDurationMs={1000}
          text="Update branch"
          accent="neutral"
          variant="tonal"
          size="sm"
          errorToMessage={errorToMessage}
          onPress={async () => {
            await onEdit({
              kind: "updateBranch",
              expectedHeadSha: pullRequest.headSha,
            });
          }}
        />
      ) : null}
    </View>
  );
}

const isCommittingMergeMethod = (
  method: PullRequestMergeMethod,
): method is PullRequestCommittingMergeMethod => method !== "rebase";

interface CommitMessageDraft {
  prefilled: PullRequestMergeCommitMessage;
  draft: PullRequestMergeCommitMessage;
}

const editedCommitMessage = (
  commit: CommitMessageDraft | null,
): PullRequestMergeCommitMessage | undefined => {
  if (commit === null) return undefined;
  const { prefilled, draft } = commit;
  if (draft.title === prefilled.title && draft.body === prefilled.body) {
    return undefined;
  }
  return draft;
};

interface MergeCommitMessageFieldsProps {
  value: PullRequestMergeCommitMessage;
  onChange: (value: PullRequestMergeCommitMessage) => void;
}

function MergeCommitMessageFields({
  value,
  onChange,
}: MergeCommitMessageFieldsProps): ReactNode {
  return (
    <View className="gap-m">
      <FormItem
        label="Commit message"
        render={({ labelId, describedBy, invalid, required }) => (
          <InputText
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            aria-required={required}
            invalid={invalid}
            value={value.title}
            onChangeText={(title) => {
              onChange({ ...value, title });
            }}
          />
        )}
      />
      <FormItem
        label="Extended description"
        render={({ labelId, describedBy, invalid, required }) => (
          <TextArea
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            aria-required={required}
            invalid={invalid}
            value={value.body}
            numberOfLines={6}
            onChangeText={(body) => {
              onChange({ ...value, body });
            }}
          />
        )}
      />
    </View>
  );
}

/**
 * The merge itself: a method among what the repository allows, behind a
 * confirmation. The button is an affordance read from a state that may be
 * stale; GitHub's refusal, with the head sha the screen saw, is the guard.
 * The confirmation shows the commit GitHub would write, sent only when edited
 * so that an untouched one stays GitHub's own. A blocked merge offers
 * auto-merge beside it, and an auto-merge set or asked for takes its place;
 * each read of the pull request picks again, so an approval landing turns the
 * box back to the merge button.
 */
export function PullRequestMergeButton({
  detail,
  onEdit,
}: PullRequestActionProps): ReactNode {
  const { pullRequest } = detail;
  const [chosen, setChosen] = useState<PullRequestMergeMethod | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [commit, setCommit] = useState<CommitMessageDraft | null>(null);
  const reviewflowRead = useReviewflowPrRead(pullRequest);
  if (pullRequest.state !== "open") return null;

  const reviewflowPr = reviewflowRead?.value?.pr ?? null;
  const { mergeMethods } = pullRequest;
  const method =
    chosen !== null && mergeMethods.includes(chosen) ? chosen : mergeMethods[0];
  const blockReason = pullRequestBlockReason(pullRequest, reviewflowPr);
  const offer = autoMergeOffer({
    pullRequest,
    blockReason,
    reviewflowPr,
    reviewflowReading:
      reviewflowRead?.value === null && reviewflowRead.error === null,
  });

  if (offer.kind === "enabled" || offer.kind === "requested") {
    return (
      <AutoMergeStatus
        pullRequest={pullRequest}
        offer={offer}
        blockReason={blockReason}
        onEdit={onEdit}
      />
    );
  }

  return (
    <>
      <MergeButton
        mergeMethods={mergeMethods}
        method={method}
        blockReason={blockReason}
        onMethodChange={setChosen}
        onPress={() => {
          if (method === undefined) return;
          const prefilled = isCommittingMergeMethod(method)
            ? pullRequest.mergeCommitMessages[method]
            : null;
          setCommit(
            prefilled === null ? null : { prefilled, draft: prefilled },
          );
          setConfirming(true);
        }}
      />
      {method !== undefined &&
      (offer.kind === "available" || offer.kind === "unavailable") ? (
        <EnableAutoMergeButton
          pullRequest={pullRequest}
          offer={offer}
          method={method}
          onEdit={onEdit}
        />
      ) : null}
      {method === undefined ? null : (
        <QuestionAlertDialog
          expectedDurationMs={1000}
          visible={confirming}
          accent="success"
          title="Merge this pull request?"
          confirmText={mergeMethodLabel(method)}
          confirmDisabled={commit !== null && commit.draft.title.trim() === ""}
          errorToMessage={errorToMessage}
          content={
            commit === null ? undefined : (
              <MergeCommitMessageFields
                value={commit.draft}
                onChange={(draft) => {
                  setCommit({ ...commit, draft });
                }}
              />
            )
          }
          onConfirm={async () => {
            const commitMessage = editedCommitMessage(commit);
            await onEdit({
              kind: "merge",
              method,
              expectedHeadSha: pullRequest.headSha,
              ...(commitMessage === undefined ? {} : { commitMessage }),
            });
            setConfirming(false);
          }}
          onCancel={() => {
            setConfirming(false);
          }}
        >
          {`#${String(pullRequest.number)} goes into ${pullRequest.baseRef} on GitHub, under your login.`}
        </QuestionAlertDialog>
      )}
    </>
  );
}

/** Closing is under the comment box, since it requires saying why. */
export function PullRequestReopen({
  detail,
  onEdit,
}: PullRequestActionProps): ReactNode {
  const { pullRequest } = detail;
  if (!pullRequest.viewerCanUpdate || pullRequest.state !== "closed") {
    return null;
  }

  return (
    <ActionButton
      expectedDurationMs={1000}
      text="Reopen pull request"
      accent="neutral"
      variant="tonal"
      size="sm"
      errorToMessage={errorToMessage}
      onPress={async () => {
        await onEdit({ kind: "state", state: "open" });
      }}
    />
  );
}
