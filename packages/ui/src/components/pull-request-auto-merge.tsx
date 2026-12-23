import type {
  PullRequestDetail,
  PullRequestEdit,
  PullRequestMergeMethod,
} from "@reviewflow/sdk";
import {
  ActionButton,
  ActionSplitButton,
  Button,
  IconButton,
  SplitButtonOption,
  Text,
  Tooltip,
  View,
} from "alouette";
import { InfoRegularIcon } from "alouette-icons/phosphor-icons/Info";
import type { ReactNode } from "react";
import { useState } from "react";
import { useOptionalPullRequestDataSource } from "../dataSource.ts";
import { errorToMessage } from "../services/errorToMessage.ts";
import type {
  AutoMergeOffer,
  AutoMergeRequestVia,
  AutoMergeSkipCi,
  AutoMergeVia,
} from "./auto-merge-offer.ts";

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

interface SkipCiAutoMergeButtonProps extends AutoMergeProps {
  via: Extract<AutoMergeRequestVia, { kind: "githubWithCommitMessage" }>;
  skipCi: AutoMergeSkipCi;
}

/**
 * Whether the squash commit skips the CI is picked in the menu, then enabled.
 * Once the pull request asks for `[skip ci]` it is the only option left: the
 * bot disables an auto-merge without it. The button stays the same one, so
 * that an auto-merge refused after its label was added keeps its error shown.
 */
function SkipCiAutoMergeButton({
  pullRequest,
  onEdit,
  via,
  skipCi,
}: SkipCiAutoMergeButtonProps): ReactNode {
  const send = useSendAndFollow(pullRequest, onEdit);
  const [chosen, setChosen] = useState("default");
  const isOn = skipCi.kind === "on";
  const skipCiMessage = isOn ? via.commitMessage : skipCi.commitMessage;
  return (
    <ActionSplitButton
      expectedDurationMs={1000}
      menuLabel="Auto-merge commit message"
      value={isOn ? "skipCi" : chosen}
      accent="success"
      variant="tonal"
      size="sm"
      errorMessageVariant="flat"
      errorToMessage={errorToMessage}
      onValueChange={setChosen}
      onPress={(value) =>
        send({
          kind: "enableAutoMerge",
          method: "squash",
          expectedHeadSha: pullRequest.headSha,
          commitMessage: value === "skipCi" ? skipCiMessage : via.commitMessage,
          ...(value === "skipCi" && skipCi.kind === "available"
            ? { addLabels: [skipCi.label] }
            : {}),
        })
      }
    >
      <SplitButtonOption
        value="default"
        label="Enable auto-merge"
        description={
          isOn
            ? "This pull request asks for [skip ci]."
            : `In your name, squashing into "${via.commitMessage.title}"`
        }
        disabled={isOn}
      />
      <SplitButtonOption
        value="skipCi"
        label="Enable auto-merge [skip ci]"
        description={
          isOn
            ? `In your name, squashing into "${skipCiMessage.title}"`
            : `Adds the label ${skipCi.label}, then squashes in your name into "${skipCiMessage.title}"`
        }
      />
    </ActionSplitButton>
  );
}

interface EnableAutoMergeButtonProps extends AutoMergeProps {
  offer: Extract<AutoMergeOffer, { kind: "available" | "unavailable" }>;
  /** the method picked in the merge button, for GitHub's auto-merge without reviewflow */
  method: PullRequestMergeMethod;
}

/** Beside the blocked merge button: merge by itself once nothing blocks. */
export function EnableAutoMergeButton({
  pullRequest,
  onEdit,
  offer,
  method,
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
  if (via.kind === "githubWithCommitMessage" && via.skipCi !== null) {
    return (
      <SkipCiAutoMergeButton
        pullRequest={pullRequest}
        via={via}
        skipCi={via.skipCi}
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
      <Text className="text-sm font-body-bold text-success">
        {offer.kind === "enabled"
          ? enabledText(offer)
          : "Auto-merge by reviewflow"}
      </Text>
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
