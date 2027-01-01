import type {
  PullRequestAutoMerge,
  PullRequestDetail,
  PullRequestEdit,
  PullRequestMergeCommitMessage,
  PullRequestMergeMethod,
  ReviewflowPrDetail,
} from "@reviewflow/sdk";

/** How an auto-merge is asked for, and so how it is cancelled. */
export type AutoMergeVia =
  | { kind: "github" }
  | { kind: "reviewflow"; label: string };

/**
 * `[skip ci]` in the commit message of the auto-merge asked for:
 * - `available`: with `label` added first, so that the bot expects
 *   `commitMessage`;
 * - `on`: the pull request asks for it already, and the bot expects nothing
 *   else.
 */
export type AutoMergeSkipCi =
  | {
      kind: "available";
      label: string;
      commitMessage: PullRequestMergeCommitMessage;
    }
  | { kind: "on" };

/**
 * How the app asks for an auto-merge: always GitHub's, in the viewer's name.
 * With reviewflow, a squash with the commit message its bot expects, so the
 * bot leaves it to the viewer instead of taking it over in its own name.
 */
export type AutoMergeRequestVia =
  | { kind: "github" }
  | {
      kind: "githubWithCommitMessage";
      commitMessage: PullRequestMergeCommitMessage;
      /** null when the account has no skip-ci label */
      skipCi: AutoMergeSkipCi | null;
    };

/**
 * What the merge box offers about auto-merge:
 * - `enabled`: GitHub's auto-merge is set; `cancelVia` null when the viewer
 *   may not cancel it;
 * - `requested`: reviewflow's label is on the pull request and GitHub's
 *   auto-merge is not set yet: reviewflow is about to merge or set it in its
 *   own name; `via` null when the viewer cannot take it over in theirs;
 * - `available`: the merge is blocked and auto-merge can be asked for;
 * - `unavailable`: it could be, once `reason` is gone;
 * - `none`: nothing to offer, the merge button says it all.
 */
export type AutoMergeOffer =
  | {
      kind: "enabled";
      autoMerge: PullRequestAutoMerge;
      cancelVia: AutoMergeVia | null;
    }
  | { kind: "requested"; label: string; via: AutoMergeRequestVia | null }
  | { kind: "available"; via: AutoMergeRequestVia }
  | { kind: "unavailable"; reason: string }
  | { kind: "none" };

export interface AutoMergeOfferParams {
  pullRequest: Pick<
    PullRequestDetail,
    | "autoMerge"
    | "labels"
    | "mergeMethods"
    | "mergeState"
    | "number"
    | "title"
    | "viewerCanDisableAutoMerge"
    | "viewerCanEnableAutoMerge"
  >;
  /** why the merge is refused right now; null: it can be merged */
  blockReason: string | null;
  /** null: no reviewflow, no copy, or still reading (see `reviewflowReading`) */
  reviewflowPr: Pick<
    ReviewflowPrDetail,
    "autoMergeCommitMessage" | "automergeLabel" | "skipCiLabel"
  > | null;
  reviewflowReading: boolean;
}

/** Auto-merge waits on reviews and checks; a conflict or a draft it cannot. */
const waitsForAutoMerge = (
  mergeState: PullRequestDetail["mergeState"],
): boolean =>
  mergeState === "blocked" ||
  mergeState === "behind" ||
  mergeState === "unstable" ||
  mergeState === "hasHooks";

/**
 * reviewflow squashes, and only a squash commit takes its message. Until its
 * bot has written the message, the title it expects without options or
 * commit notes.
 */
const squashCommitMessage = (
  pullRequest: Pick<PullRequestDetail, "mergeMethods" | "number" | "title">,
  reviewflowPr: Pick<ReviewflowPrDetail, "autoMergeCommitMessage">,
): PullRequestMergeCommitMessage | null => {
  if (!pullRequest.mergeMethods.includes("squash")) return null;
  return (
    reviewflowPr.autoMergeCommitMessage ?? {
      title: `${pullRequest.title} (#${String(pullRequest.number)})`,
      body: "",
    }
  );
};

/** `[skip ci]` sits between the title and the number, where the bot writes it. */
const skipCiCommitMessage = (
  { title, body }: PullRequestMergeCommitMessage,
  number: number,
): PullRequestMergeCommitMessage => {
  const numberSuffix = ` (#${String(number)})`;
  const skipCiSuffix = ` [skip ci]${numberSuffix}`;
  if (title.endsWith(skipCiSuffix)) return { title, body };
  const titleWithoutNumber = title.endsWith(numberSuffix)
    ? title.slice(0, -numberSuffix.length)
    : title;
  return { title: `${titleWithoutNumber}${skipCiSuffix}`, body };
};

/**
 * The label decides over the message read, which the bot writes again only
 * once it heard of the label.
 */
export const autoMergeRequestVia = (
  pullRequest: Pick<
    PullRequestDetail,
    "labels" | "mergeMethods" | "number" | "title"
  >,
  reviewflowPr: Pick<
    ReviewflowPrDetail,
    "autoMergeCommitMessage" | "skipCiLabel"
  > | null,
): AutoMergeRequestVia => {
  if (reviewflowPr === null) return { kind: "github" };
  const commitMessage = squashCommitMessage(pullRequest, reviewflowPr);
  if (commitMessage === null) return { kind: "github" };

  const { skipCiLabel: label } = reviewflowPr;
  if (label === null) {
    return { kind: "githubWithCommitMessage", commitMessage, skipCi: null };
  }
  const withSkipCi = skipCiCommitMessage(commitMessage, pullRequest.number);
  if (
    withSkipCi.title === commitMessage.title ||
    pullRequest.labels.some(({ name }) => name === label)
  ) {
    return {
      kind: "githubWithCommitMessage",
      commitMessage: withSkipCi,
      skipCi: { kind: "on" },
    };
  }
  return {
    kind: "githubWithCommitMessage",
    commitMessage,
    skipCi: { kind: "available", label, commitMessage: withSkipCi },
  };
};

/**
 * The message of the commit a merge with `method` writes: for a squash the one
 * reviewflow prepared, else GitHub's default one. null: a rebase writes none.
 */
export const mergeCommitMessage = (
  pullRequest: Pick<
    PullRequestDetail,
    "labels" | "mergeCommitMessages" | "mergeMethods" | "number" | "title"
  >,
  reviewflowPr: Parameters<typeof autoMergeRequestVia>[1],
  method: PullRequestMergeMethod,
): PullRequestMergeCommitMessage | null => {
  if (method === "rebase") return null;
  if (method === "squash") {
    const via = autoMergeRequestVia(pullRequest, reviewflowPr);
    if (via.kind === "githubWithCommitMessage") return via.commitMessage;
  }
  return pullRequest.mergeCommitMessages[method];
};

/** `method` is for an auto-merge without reviewflow, which squashes. */
export const enableAutoMergeEdit = (
  via: AutoMergeRequestVia,
  pullRequest: Pick<PullRequestDetail, "headSha">,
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

const canAskForAutoMerge = (
  pullRequest: Pick<
    PullRequestDetail,
    "mergeMethods" | "mergeState" | "viewerCanEnableAutoMerge"
  >,
): boolean =>
  pullRequest.mergeMethods.length > 0 &&
  waitsForAutoMerge(pullRequest.mergeState) &&
  pullRequest.viewerCanEnableAutoMerge;

/**
 * The app holds the viewer's token, so it always asks for GitHub's
 * auto-merge in their name, whatever their merge-by setting; reviewflow's
 * label would have its bot merge in its own name.
 */
export const autoMergeOffer = ({
  pullRequest,
  blockReason,
  reviewflowPr,
  reviewflowReading,
}: AutoMergeOfferParams): AutoMergeOffer => {
  const label = reviewflowPr?.automergeLabel ?? null;
  const labelled =
    label !== null && pullRequest.labels.some(({ name }) => name === label);

  if (pullRequest.autoMerge !== null) {
    const cancelVia = ((): AutoMergeVia | null => {
      if (labelled) return { kind: "reviewflow", label };
      if (pullRequest.viewerCanDisableAutoMerge) return { kind: "github" };
      return null;
    })();
    return { kind: "enabled", autoMerge: pullRequest.autoMerge, cancelVia };
  }
  if (labelled) {
    return {
      kind: "requested",
      label,
      via: canAskForAutoMerge(pullRequest)
        ? autoMergeRequestVia(pullRequest, reviewflowPr)
        : null,
    };
  }
  if (blockReason === null || !canAskForAutoMerge(pullRequest)) {
    return { kind: "none" };
  }
  if (reviewflowReading) {
    return { kind: "unavailable", reason: "Reading reviewflow…" };
  }
  return {
    kind: "available",
    via: autoMergeRequestVia(pullRequest, reviewflowPr),
  };
};

export interface ApprovalAutoMergeParams {
  pullRequest: Pick<
    PullRequestDetail,
    | "autoMerge"
    | "labels"
    | "mergeMethods"
    | "number"
    | "title"
    | "viewerCanEnableAutoMerge"
  >;
  reviewflowPr: Pick<
    ReviewflowPrDetail,
    | "approvalReleasesAutoMerge"
    | "author"
    | "autoMergeCommitMessage"
    | "automergeLabel"
  > | null;
}

/**
 * A GitHub App's login, which no account can take, unlike one ending in
 * `-bot`; a bot named in the account's options is not recognised here.
 */
const isBotLogin = (login: string): boolean => login.endsWith("[bot]");

/**
 * The commit message of the auto-merge an approval enables first, null when
 * it enables none. Only on a bot's pull request whose automerge reviewflow
 * holds back until a human approves, and only when the viewer's approval is one
 * it waits for: GitHub would not. The approver decides, and enabling it
 * before the approval lands leaves the bot no window to merge in its own
 * name. A human's request stays theirs.
 */
export const approvalAutoMergeCommitMessage = ({
  pullRequest,
  reviewflowPr,
}: ApprovalAutoMergeParams): PullRequestMergeCommitMessage | null => {
  if (reviewflowPr === null) return null;
  const { author, automergeLabel: label } = reviewflowPr;
  if (
    reviewflowPr.approvalReleasesAutoMerge !== true ||
    author === null ||
    !isBotLogin(author) ||
    label === null ||
    !pullRequest.labels.some(({ name }) => name === label) ||
    pullRequest.autoMerge !== null ||
    !pullRequest.viewerCanEnableAutoMerge
  ) {
    return null;
  }
  return squashCommitMessage(pullRequest, reviewflowPr);
};

/** GitHub refuses an auto-merge on a pull request it can merge right away. */
const isCleanStatusRefusal = (error: unknown): boolean =>
  error instanceof Error && error.message.includes("is in clean status");

export interface EnableAutoMergeBeforeApprovalParams {
  commitMessage: PullRequestMergeCommitMessage;
  /** the head the approval is for */
  expectedHeadSha: string;
  onEdit: (edit: PullRequestEdit) => Promise<void>;
}

/**
 * Throws when the approval must not follow. A pull request GitHub can
 * already merge needs no auto-merge: the approval alone goes, and the bot
 * follows the approver's merge-by setting.
 */
export const enableAutoMergeBeforeApproval = async ({
  commitMessage,
  expectedHeadSha,
  onEdit,
}: EnableAutoMergeBeforeApprovalParams): Promise<void> => {
  try {
    await onEdit({
      kind: "enableAutoMerge",
      method: "squash",
      expectedHeadSha,
      commitMessage,
    });
  } catch (error) {
    if (isCleanStatusRefusal(error)) return;
    throw new Error(
      `Auto-merge could not be enabled in your name, so the approval was not sent: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
};
