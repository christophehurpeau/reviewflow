import type {
  PullRequestDetail,
  PullRequestEdit,
  PullRequestMergeMethod,
} from "@reviewflow/sdk";
import { ActionButton, Button, Text, View } from "alouette";
import type { ReactNode } from "react";
import { useOptionalPullRequestDataSource } from "../dataSource.ts";
import { errorToMessage } from "../services/errorToMessage.ts";
import type {
  AutoMergeOffer,
  AutoMergeRequestVia,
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
  return (
    <RequestAutoMergeButton
      pullRequest={pullRequest}
      via={offer.via}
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
    ? `Auto-merge enabled (${methodNames[autoMerge.method]})`
    : `Auto-merge enabled by @${autoMerge.enabledBy} (${methodNames[autoMerge.method]})`;

/**
 * In place of the merge button while an auto-merge is set or asked for:
 * GitHub merges by itself, so there is nothing to press but the cancel, and,
 * while only reviewflow's label asks for it, taking it over in one's name.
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
    <View className="gap-xxs">
      <View className="flex-row flex-wrap items-center gap-xs">
        <Text className="text-sm font-body-bold text-success">
          {offer.kind === "enabled"
            ? enabledText(offer)
            : "Auto-merge asked of reviewflow, which merges in its own name"}
        </Text>
        {offer.kind === "requested" && offer.via !== null ? (
          <RequestAutoMergeButton
            pullRequest={pullRequest}
            via={offer.via}
            method={pullRequest.mergeMethods[0] ?? "squash"}
            text="Enable auto-merge in my name"
            onEdit={onEdit}
          />
        ) : null}
        {cancelVia === null ? null : (
          <ActionButton
            expectedDurationMs={1000}
            text="Cancel auto-merge"
            accent="neutral"
            variant="soft"
            size="sm"
            errorMessageVariant="flat"
            errorToMessage={errorToMessage}
            onPress={() => send(cancelEdit(cancelVia))}
          />
        )}
      </View>
      {offer.kind === "requested" ? (
        <>
          {/* the bot waits silently on failing checks and on a restricted approval, trying again on each push, review or check */}
          <Text className="text-xs text-muted">
            reviewflow merges or sets GitHub&apos;s auto-merge once no check
            fails and, on a bot&apos;s pull request, once a required approval is
            given.
          </Text>
          {blockReason === null ? null : (
            <Text className="text-xs text-muted">{blockReason}</Text>
          )}
        </>
      ) : null}
    </View>
  );
}
