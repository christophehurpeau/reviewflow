import type { PullRequestDetail, PullRequestEdit } from "@reviewflow/sdk";
import {
  ActionErrorMessage,
  Box,
  Button,
  Code,
  ErrorMessage,
  Text,
  View,
} from "alouette";
import type { ComponentRef, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { usePullRequestDataSource } from "../dataSource.ts";
import { usePullRequestReviewDraft } from "../services/PullRequestReviewDraftProvider.tsx";
import type { ReviewedRange } from "../services/PullRequestReviewDraftProvider.tsx";
import { errorToMessage } from "../services/errorToMessage.ts";
import type { PullRequestToMerge } from "./merge-details.tsx";
import { MergeStepButton } from "./merge-details.tsx";
import { useConfirmEdit } from "./use-confirm-edit.ts";
import { usePullRequestMerge } from "./use-pull-request-merge.ts";
import type { PullRequestConfirmDataSource } from "./use-pull-request-to-confirm.ts";

/** how long the bar says it is done before it goes */
const doneShownMs = 4000;

type DoneKind = "enableAutoMerge" | "merge";

interface MergeBarStepProps {
  pullRequest: PullRequestDetail;
  dataSource: PullRequestConfirmDataSource;
  /** the head of the diff shown, the only one merged */
  shownHeadSha: string;
  /** why the diff shown cannot be merged, over what the read says */
  staleReason: string | null;
  /** shows the latest diff; null when it is shown, or it cannot */
  onShowLatest: (() => void) | null;
  /** the merge is on its way */
  onPendingChange: (pending: boolean) => void;
  onDone: (kind: DoneKind) => void;
  onClose: () => void;
}

/** The merge in a sentence, or why there is none; the title as it is written. */
function MergeSentence({
  pr,
}: {
  pr: Pick<PullRequestToMerge, "baseRef" | "step">;
}): ReactNode {
  const { step, baseRef } = pr;
  if (step.kind === "refused" || step.kind === "computing") {
    return <Text className="text-sm">{step.reason}</Text>;
  }
  return (
    <>
      {/* in full: it is what gets written */}
      <Text className="text-sm">
        {step.kind === "merge" ? "Merge into " : "Auto-merge into "}
        <Code className="text-xs">{baseRef}</Code>
        {step.commitTitle === null ? null : (
          <>
            {" as "}
            <Text className="text-sm font-body-bold">{step.commitTitle}</Text>
          </>
        )}
      </Text>
      {step.note === null ? null : (
        <Text className="text-sm text-muted">{step.note}</Text>
      )}
    </>
  );
}

/** What is said on the left, the presses on the right; stacked on a phone. */
function BarRow({
  children,
  actions,
}: {
  children: ReactNode;
  actions: ReactNode;
}): ReactNode {
  return (
    <View className="gap-xs sm:flex-row sm:items-center sm:gap-m">
      <View className="min-w-0 sm:flex-1">{children}</View>
      <View className="flex-row flex-wrap items-center justify-end gap-sm">
        {actions}
      </View>
    </View>
  );
}

const dismissButton = (onClose: () => void, disabled = false): ReactNode => (
  <Button
    text="Dismiss"
    accent="neutral"
    variant="soft"
    disabled={disabled}
    onPress={onClose}
  />
);

function MergeBarStep({
  pullRequest,
  dataSource,
  shownHeadSha,
  staleReason,
  onShowLatest,
  onPendingChange,
  onDone,
  onClose,
}: MergeBarStepProps): ReactNode {
  const asked = useRef<DoneKind>("merge");
  const { target, onConfirm, onReadAgain } = usePullRequestMerge(pullRequest, {
    dataSource,
    shownHeadSha,
    onDone: () => {
      onDone(asked.current);
    },
  });
  const confirm = useConfirmEdit(target, async (edit: PullRequestEdit) => {
    asked.current = edit.kind === "merge" ? "merge" : "enableAutoMerge";
    await onConfirm(edit);
  });
  // left while in flight, the bar would lose GitHub's refusal, and the page's
  // own button would offer a second merge
  const pending = confirm.state === "loading";
  useEffect(() => {
    onPendingChange(pending);
  }, [pending, onPendingChange]);

  return (
    <>
      <BarRow
        actions={
          <>
            {dismissButton(onClose, pending)}
            {onShowLatest === null ? null : (
              <Button
                text="Show the latest changes"
                accent="neutral"
                disabled={pending}
                onPress={onShowLatest}
              />
            )}
            {staleReason === null &&
            target.status === "loaded" &&
            target.pr.step.kind !== "refused" ? (
              <MergeStepButton
                step={target.pr.step}
                confirm={confirm}
                onReadAgain={onReadAgain}
                onOpenPullRequest={onClose}
              />
            ) : null}
          </>
        }
      >
        {target.status === "loading" ? (
          <Text className="text-sm text-muted">
            Reading what can be merged…
          </Text>
        ) : null}
        {target.status === "failed" ? (
          <ErrorMessage variant="flat">
            {errorToMessage(target.error)}
          </ErrorMessage>
        ) : null}
        {target.status === "loaded" ? (
          <MergeSentence
            pr={
              staleReason === null
                ? target.pr
                : {
                    baseRef: target.pr.baseRef,
                    step: { kind: "refused", reason: staleReason },
                  }
            }
          />
        ) : null}
      </BarRow>
      <ActionErrorMessage
        variant="flat"
        action={confirm}
        errorToMessage={errorToMessage}
      />
    </>
  );
}

interface PullRequestMergeBarProps {
  pullRequest: PullRequestDetail;
  /** dismissed, or merged */
  onClose: () => void;
  /** how much of the screen's bottom it takes, as it changes */
  onHeightChange: (height: number) => void;
}

/**
 * Why the diff shown is not what would be merged, beyond the head `mergeStep`
 * checks itself. Compares the base's name, never its sha, which moves with
 * every merge into it.
 */
const staleReasonOf = (
  shown: ReviewedRange,
  latest: ReviewedRange | null,
  canFollow: boolean,
): string | null => {
  if (latest === null) return null;
  const retargeted =
    shown.baseRef !== undefined &&
    latest.baseRef !== undefined &&
    shown.baseRef !== latest.baseRef;
  if (!canFollow && (retargeted || shown.head !== latest.head)) {
    return "Your pending comments keep the diff on an earlier version.";
  }
  return retargeted
    ? "The base branch changed since this diff was shown."
    : null;
};

/**
 * The merge asked for from outside the page, confirmed under the diff being
 * read: stuck to the bottom of the screen, it says what a press does, by the
 * same rules as `MergeDialog`, on the head the diff shows. Nothing for a data
 * source without reviewflow, whose commit message it writes.
 */
export function PullRequestMergeBar({
  pullRequest,
  onClose,
  onHeightChange,
}: PullRequestMergeBarProps): ReactNode {
  const dataSource = usePullRequestDataSource();
  const detail = dataSource.usePart(pullRequest, "detail");
  const { shas, latest, follow } = usePullRequestReviewDraft();
  const [done, setDone] = useState<DoneKind | null>(null);
  const [pending, setPending] = useState(false);
  // a merge on its way keeps its bar, whatever the diff moves to meanwhile
  const [held, setHeld] = useState(shas);
  if (!pending && held !== shas) setHeld(shas);
  const region = useRef<ComponentRef<typeof View>>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (done === null) return undefined;
    // the buttons are gone, and the focus with them
    const element: unknown = region.current;
    if (typeof HTMLElement !== "undefined" && element instanceof HTMLElement) {
      element.focus({ preventScroll: true });
    }
    const timer = setTimeout(() => {
      close.current();
    }, doneShownMs);
    return () => {
      clearTimeout(timer);
    };
  }, [done]);

  if (dataSource.useReviewflowPr === undefined) return null;

  const moved =
    held !== null &&
    latest !== null &&
    (latest.head !== held.head || latest.baseRef !== held.baseRef);
  let doneText = "";
  if (done !== null) {
    doneText = done === "merge" ? "Merged." : "Auto-merge enabled.";
  }

  return (
    <View
      ref={region}
      role="region"
      aria-label="Merge this pull request"
      tabIndex={-1}
      className="web:sticky web:bottom-0 web:z-20 web:pb-sm"
      onLayout={(event) => {
        onHeightChange(event.nativeEvent.layout.height);
      }}
    >
      <Box className="surface gap-xs px-m py-xs">
        {/* mounted before it says anything, for it to be announced */}
        <Text
          role="status"
          className={done === null ? "sr-only" : "py-xs text-sm font-body-bold"}
        >
          {doneText}
        </Text>
        {(() => {
          if (done !== null) return null;
          if (held === null) {
            return (
              <BarRow actions={dismissButton(onClose)}>
                {detail.error === null ? (
                  <Text className="text-sm text-muted">
                    Reading what can be merged…
                  </Text>
                ) : (
                  <ErrorMessage variant="flat">{detail.error}</ErrorMessage>
                )}
              </BarRow>
            );
          }
          return (
            <MergeBarStep
              key={`${held.head} ${held.baseRef ?? ""}`}
              pullRequest={pullRequest}
              dataSource={dataSource as PullRequestConfirmDataSource}
              shownHeadSha={held.head}
              staleReason={staleReasonOf(held, latest, follow !== null)}
              onShowLatest={moved ? follow : null}
              onPendingChange={setPending}
              onDone={setDone}
              onClose={onClose}
            />
          );
        })()}
      </Box>
    </View>
  );
}
