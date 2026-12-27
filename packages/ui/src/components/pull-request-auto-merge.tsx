import type {
  PullRequestDetail,
  PullRequestEdit,
  PullRequestMergeMethod,
} from "@reviewflow/sdk";
import {
  AccentScope,
  ActionButton,
  Button,
  IconButton,
  MenuItem,
  Text,
  Tooltip,
  View,
} from "alouette";
import { InfoRegularIcon } from "alouette-icons/phosphor-icons/Info";
import type { ReactNode } from "react";
import { useState } from "react";
import { useOptionalPullRequestDataSource } from "../dataSource.ts";
import { useOptionalPullRequestReviewDraft } from "../services/PullRequestReviewDraftProvider.tsx";
import { errorToMessage } from "../services/errorToMessage.ts";
import type {
  AutoMergeOffer,
  AutoMergeRequestVia,
  AutoMergeVia,
} from "./auto-merge-offer.ts";
import { MenuSplitButton } from "./menu-split-button.tsx";
import { useMenuSplitAction } from "./use-menu-split-action.ts";

const methodNames: Record<PullRequestMergeMethod, string> = {
  merge: "merge commit",
  rebase: "rebase",
  squash: "squash",
};

const enableEdit = (
  via: AutoMergeRequestVia,
  pullRequest: PullRequestDetail,
  method: PullRequestMergeMethod,
): PullRequestEdit => {
  switch (via.kind) {
    case "githubWithCommitMessage": {
      return {
        kind: "enableAutoMerge",
        method: "squash",
        expectedHeadSha: pullRequest.headSha,
        commitMessage: via.commitMessage,
      };
    }
    case "github": {
      return {
        kind: "enableAutoMerge",
        method,
        expectedHeadSha: pullRequest.headSha,
      };
    }
    default: {
      return via satisfies never;
    }
  }
};

const enableAriaLabel = (
  via: AutoMergeRequestVia,
  method: PullRequestMergeMethod,
): string => {
  switch (via.kind) {
    case "githubWithCommitMessage": {
      return `Enable GitHub's auto-merge in your name, squashing into "${via.commitMessage.title}"`;
    }
    case "github": {
      return `Enable GitHub's auto-merge (${methodNames[method]})`;
    }
    default: {
      return via satisfies never;
    }
  }
};

const cancelEdit = (via: AutoMergeVia): PullRequestEdit =>
  via.kind === "reviewflow"
    ? { kind: "labels", add: [], remove: [via.label] }
    : { kind: "disableAutoMerge" };

/**
 * Sends the edit; when GitHub refuses it, the pull request is read again
 * before the error shows: a refusal usually means the state moved (it became
 * mergeable, someone else set or cancelled auto-merge), and the box follows.
 * Outside a provider (a host's side card) there is nothing to read again.
 */
const useSendAndFollow = (
  pullRequest: PullRequestDetail,
  onEdit: (edit: PullRequestEdit) => Promise<void>,
): ((edit: PullRequestEdit) => Promise<void>) => {
  const dataSource = useOptionalPullRequestDataSource();
  return async (edit) => {
    try {
      await onEdit(edit);
    } catch (error) {
      await dataSource?.reload(pullRequest, ["detail"]);
      throw error;
    }
  };
};

interface AutoMergeProps {
  pullRequest: PullRequestDetail;
  onEdit: (edit: PullRequestEdit) => Promise<void>;
}

interface RequestAutoMergeButtonProps extends AutoMergeProps {
  via: AutoMergeRequestVia;
  method: PullRequestMergeMethod;
  text: string;
}

function RequestAutoMergeButton({
  pullRequest,
  onEdit,
  via,
  method,
  text,
}: RequestAutoMergeButtonProps): ReactNode {
  const send = useSendAndFollow(pullRequest, onEdit);
  return (
    <ActionButton
      expectedDurationMs={1000}
      text={text}
      aria-label={enableAriaLabel(via, method)}
      accent="success"
      variant="tonal"
      size="sm"
      errorMessageVariant="flat"
      errorToMessage={errorToMessage}
      onPress={() => send(enableEdit(via, pullRequest, method))}
    />
  );
}

interface AutoMergeMenuButtonProps extends AutoMergeProps {
  via: AutoMergeRequestVia;
  method: PullRequestMergeMethod;
  /** null when the viewer may not bypass what blocks the merge */
  onMergeAsAdmin: (() => void) | null;
}

/**
 * The button enables auto-merge. In its menu, whether the squash commit skips
 * the CI is only picked, for the button to run; merging as an admin asks for
 * its confirmation at once.
 * Once the pull request asks for `[skip ci]` it is the only auto-merge left:
 * the bot disables one without it. The button stays the same one, so that an
 * auto-merge refused after its label was added keeps its error shown.
 */
function AutoMergeMenuButton({
  pullRequest,
  onEdit,
  via,
  method,
  onMergeAsAdmin,
}: AutoMergeMenuButtonProps): ReactNode {
  const send = useSendAndFollow(pullRequest, onEdit);
  const { status, run } = useMenuSplitAction();
  const [skipCiChosen, setSkipCiChosen] = useState(false);
  const skipCi = via.kind === "githubWithCommitMessage" ? via.skipCi : null;
  const isOn = skipCi?.kind === "on";
  const skipsCi = isOn || (skipCi !== null && skipCiChosen);
  const edit: PullRequestEdit =
    skipsCi && skipCi?.kind === "available"
      ? {
          kind: "enableAutoMerge",
          method: "squash",
          expectedHeadSha: pullRequest.headSha,
          commitMessage: skipCi.commitMessage,
          addLabels: [skipCi.label],
        }
      : enableEdit(via, pullRequest, method);

  return (
    <MenuSplitButton
      text={skipsCi ? "Enable auto-merge [skip ci]" : "Enable auto-merge"}
      aria-label={skipCi === null ? enableAriaLabel(via, method) : undefined}
      menuLabel="Auto-merge options"
      accent="success"
      status={status}
      expectedDurationMs={1000}
      errorMessageVariant="flat"
      onPress={() => {
        run(() => send(edit));
      }}
    >
      {via.kind === "githubWithCommitMessage" && via.skipCi !== null ? (
        <>
          <MenuItem
            label="Enable auto-merge"
            description={
              isOn
                ? "This pull request asks for [skip ci]."
                : `In your name, squashing into "${via.commitMessage.title}"`
            }
            checked={!skipsCi}
            disabled={isOn}
            onPress={() => {
              setSkipCiChosen(false);
            }}
          />
          <MenuItem
            label="Enable auto-merge [skip ci]"
            description={
              via.skipCi.kind === "on"
                ? `In your name, squashing into "${via.commitMessage.title}"`
                : `Adds the label ${via.skipCi.label}, then squashes in your name into "${via.skipCi.commitMessage.title}"`
            }
            checked={skipsCi}
            onPress={() => {
              setSkipCiChosen(true);
            }}
          />
        </>
      ) : null}
      {onMergeAsAdmin === null ? null : (
        <MenuItem
          label="Merge as admin"
          accent="warning"
          description="Now, bypassing the branch protections"
          onPress={onMergeAsAdmin}
        />
      )}
    </MenuSplitButton>
  );
}

interface EnableAutoMergeButtonProps extends AutoMergeProps {
  offer: Extract<AutoMergeOffer, { kind: "available" | "unavailable" }>;
  /** the method picked in the merge button, for GitHub's auto-merge without reviewflow */
  method: PullRequestMergeMethod;
  /** asks to confirm the merge; null when the viewer may not merge as an admin */
  onMergeAsAdmin: (() => void) | null;
}

function EnableAutoMergeControl({
  pullRequest,
  onEdit,
  offer,
  method,
  onMergeAsAdmin,
}: EnableAutoMergeButtonProps): ReactNode {
  if (offer.kind === "unavailable") {
    return (
      <Button
        text="Enable auto-merge"
        accent="success"
        variant="tonal"
        size="sm"
        disabledReason={offer.reason}
      />
    );
  }
  const { via } = offer;
  const offersSkipCi =
    via.kind === "githubWithCommitMessage" && via.skipCi !== null;
  if (offersSkipCi || onMergeAsAdmin !== null) {
    return (
      <AutoMergeMenuButton
        pullRequest={pullRequest}
        via={via}
        method={method}
        onMergeAsAdmin={onMergeAsAdmin}
        onEdit={onEdit}
      />
    );
  }
  return (
    <RequestAutoMergeButton
      pullRequest={pullRequest}
      via={via}
      method={method}
      text="Enable auto-merge"
      onEdit={onEdit}
    />
  );
}

export const headMovedText =
  "New commits were pushed since the diff was shown.";

/** Nothing confirms an auto-merge: what it would take in is said beside it. */
function HeadMovedNotice({
  pullRequest,
}: Pick<AutoMergeProps, "pullRequest">): ReactNode {
  const shown = useOptionalPullRequestReviewDraft()?.shas ?? null;
  if (shown === null || shown.head === pullRequest.headSha) return null;
  return <Text className="text-xs text-muted">{headMovedText}</Text>;
}

/** Beside the blocked merge button: merge by itself once nothing blocks. */
export function EnableAutoMergeButton(
  props: EnableAutoMergeButtonProps,
): ReactNode {
  return (
    <>
      <EnableAutoMergeControl {...props} />
      <HeadMovedNotice pullRequest={props.pullRequest} />
    </>
  );
}

interface AutoMergeStatusProps extends AutoMergeProps {
  offer: Extract<AutoMergeOffer, { kind: "enabled" | "requested" }>;
  /** what still refuses the merge, shown while reviewflow waits */
  blockReason: string | null;
}

const enabledText = ({
  autoMerge,
}: Extract<AutoMergeOffer, { kind: "enabled" }>): string =>
  autoMerge.enabledBy === null
    ? "Auto-merge enabled"
    : `Auto-merge enabled by @${autoMerge.enabledBy}`;

/** the bot waits silently on failing checks and on a restricted approval, trying again on each push, review or check */
const reviewflowMergesWhen =
  "reviewflow merges in its own name, or sets GitHub's auto-merge, once no check fails and, on a bot's pull request, once a required approval is given.";

/**
 * In place of the merge button while an auto-merge is set or asked for:
 * GitHub merges by itself, so there is nothing to press but the cancel, and,
 * while only reviewflow's label asks for it, taking it over in one's name.
 * One short line, to fit beside the tabs: what reviewflow waits for is the
 * info button's tooltip.
 */
export function AutoMergeStatus({
  pullRequest,
  onEdit,
  offer,
  blockReason,
}: AutoMergeStatusProps): ReactNode {
  const send = useSendAndFollow(pullRequest, onEdit);
  const cancelVia: AutoMergeVia | null =
    offer.kind === "requested"
      ? { kind: "reviewflow", label: offer.label }
      : offer.cancelVia;
  return (
    <View className="flex-row flex-wrap items-center gap-xs">
      <AccentScope accent="success">
        <Text className="text-sm font-body-bold text-accent">
          {offer.kind === "enabled"
            ? enabledText(offer)
            : "Auto-merge by reviewflow"}
        </Text>
      </AccentScope>
      {offer.kind === "requested" ? (
        <Tooltip
          content={
            blockReason === null
              ? reviewflowMergesWhen
              : `${reviewflowMergesWhen} ${blockReason}`
          }
          render={(triggerProps) => (
            <IconButton
              {...triggerProps}
              icon={<InfoRegularIcon />}
              aria-label="When reviewflow merges"
              accent="neutral"
              variant="soft"
              size="sm"
            />
          )}
        />
      ) : null}
      {offer.kind === "requested" && offer.via !== null ? (
        <RequestAutoMergeButton
          pullRequest={pullRequest}
          via={offer.via}
          method={pullRequest.mergeMethods[0] ?? "squash"}
          text="Enable in my name"
          onEdit={onEdit}
        />
      ) : null}
      {offer.kind === "requested" && offer.via !== null ? (
        <HeadMovedNotice pullRequest={pullRequest} />
      ) : null}
      {cancelVia === null ? null : (
        <ActionButton
          expectedDurationMs={1000}
          text="Cancel"
          aria-label="Cancel auto-merge"
          accent="neutral"
          variant="soft"
          size="sm"
          errorMessageVariant="flat"
          errorToMessage={errorToMessage}
          onPress={() => send(cancelEdit(cancelVia))}
        />
      )}
    </View>
  );
}
