import type {
  PullRequestMergeCommitMessage,
  PullRequestMergeMethod,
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
  WarningAlertDialog,
} from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { useReviewflowPrRead } from "../dataSource.ts";
import { useOptionalPullRequestReviewDraft } from "../services/PullRequestReviewDraftProvider.tsx";
import { errorToMessage } from "../services/errorToMessage.ts";
import { useUnsavedEdit } from "../services/useUnsavedEdit.ts";
import { autoMergeOffer, mergeCommitMessage } from "./auto-merge-offer.ts";
import { mergeBlockReason } from "./merge-blockers.ts";
import type { PullRequestActionProps } from "./pull-request-actions-review.tsx";
import {
  AutoMergeStatus,
  EnableAutoMergeButton,
  headMovedText,
} from "./pull-request-auto-merge.tsx";

const isMergeMethod = (value: string): value is PullRequestMergeMethod =>
  value === "merge" || value === "squash" || value === "rebase";

const mergeMethodLabel = (method: PullRequestMergeMethod): string => {
  if (method === "squash") return "Squash and merge";
  if (method === "rebase") return "Rebase and merge";
  return "Create a merge commit";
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
      : mergeBlockReason({ pullRequest, reviewflowPr: null });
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

/** What the confirmation shows, and so what is merged once confirmed. */
interface MergeToConfirm {
  headSha: string;
  /** null: a rebase writes none */
  commitMessage: PullRequestMergeCommitMessage | null;
  /**
   * reviewflow was not read yet and the fields are untouched: they take its
   * message once it arrives
   */
  awaitsReviewflow: boolean;
  /** the fields were typed in */
  edited: boolean;
}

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
 * stale; GitHub's refusal, with the head sha of when the confirmation opened,
 * is the guard. The confirmation shows the commit GitHub would write, and what
 * it shows is what is sent. A squash takes the message reviewflow prepared. A
 * blocked merge offers
 * auto-merge beside it, with merging anyway in its menu for an admin: the same
 * request, whose protections GitHub lifts by itself for who may bypass them.
 * An auto-merge set or asked for takes its place;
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
  /** kept while the dialog fades out */
  const [asAdmin, setAsAdmin] = useState(false);
  const [toConfirm, setToConfirm] = useState<MergeToConfirm | null>(null);
  useUnsavedEdit(() => confirming && toConfirm?.edited === true);
  const reviewDraft = useOptionalPullRequestReviewDraft();
  const reviewflowRead = useReviewflowPrRead(pullRequest);
  if (pullRequest.state !== "open") return null;

  const reviewflowPr = reviewflowRead?.value?.pr ?? null;
  const { mergeMethods } = pullRequest;
  const method =
    chosen !== null && mergeMethods.includes(chosen) ? chosen : mergeMethods[0];
  const blockReason = mergeBlockReason({ pullRequest, reviewflowPr });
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

  const askToConfirm = (nextAsAdmin: boolean): void => {
    if (method === undefined) return;
    setToConfirm({
      headSha: pullRequest.headSha,
      commitMessage: mergeCommitMessage(pullRequest, reviewflowPr, method),
      awaitsReviewflow: method === "squash" && reviewflowRead?.value === null,
      edited: false,
    });
    setAsAdmin(nextAsAdmin);
    setConfirming(true);
  };
  // set while rendering, so that no frame shows the message being replaced
  if (
    confirming &&
    method !== undefined &&
    toConfirm?.awaitsReviewflow === true &&
    reviewflowPr !== null
  ) {
    setToConfirm({
      ...toConfirm,
      commitMessage: mergeCommitMessage(pullRequest, reviewflowPr, method),
      awaitsReviewflow: false,
    });
  }
  const ConfirmDialog = asAdmin ? WarningAlertDialog : QuestionAlertDialog;
  const commitMessage = toConfirm?.commitMessage ?? null;
  const pushedSinceShown =
    toConfirm !== null &&
    reviewDraft?.shas != null &&
    reviewDraft.shas.head !== toConfirm.headSha
      ? ` ${headMovedText}`
      : "";
  const destination = `#${String(pullRequest.number)} goes into ${pullRequest.baseRef} on GitHub, under your login`;

  return (
    <>
      <MergeButton
        mergeMethods={mergeMethods}
        method={method}
        blockReason={blockReason}
        onMethodChange={setChosen}
        onPress={() => {
          askToConfirm(false);
        }}
      />
      {method !== undefined &&
      (offer.kind === "available" || offer.kind === "unavailable") ? (
        <EnableAutoMergeButton
          pullRequest={pullRequest}
          offer={offer}
          method={method}
          onMergeAsAdmin={
            pullRequest.viewerCanMergeAsAdmin
              ? () => {
                  askToConfirm(true);
                }
              : null
          }
          onEdit={onEdit}
        />
      ) : null}
      {method === undefined ? null : (
        <ConfirmDialog
          expectedDurationMs={1000}
          visible={confirming}
          accent={asAdmin ? "warning" : "success"}
          title={
            asAdmin
              ? "Merge this pull request as an admin?"
              : "Merge this pull request?"
          }
          confirmText={
            asAdmin
              ? `${mergeMethodLabel(method)} as admin`
              : mergeMethodLabel(method)
          }
          confirmDisabled={
            commitMessage !== null && commitMessage.title.trim() === ""
          }
          errorToMessage={errorToMessage}
          content={
            toConfirm === null || commitMessage === null ? undefined : (
              <MergeCommitMessageFields
                value={commitMessage}
                onChange={(edited) => {
                  setToConfirm({
                    ...toConfirm,
                    commitMessage: edited,
                    awaitsReviewflow: false,
                    edited: true,
                  });
                }}
              />
            )
          }
          onConfirm={async () => {
            if (toConfirm === null) return;
            // what was confirmed stays shown while it is sent, or refused
            setToConfirm({ ...toConfirm, awaitsReviewflow: false });
            await onEdit({
              kind: "merge",
              method,
              expectedHeadSha: toConfirm.headSha,
              ...(commitMessage === null ? {} : { commitMessage }),
            });
            setConfirming(false);
          }}
          onCancel={() => {
            setConfirming(false);
          }}
        >
          {asAdmin
            ? `${destination}, bypassing the branch protections.${blockReason === null ? "" : ` ${blockReason}`}${pushedSinceShown}`
            : `${destination}.${pushedSinceShown}`}
        </ConfirmDialog>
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
