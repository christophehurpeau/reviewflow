import {
  formatPrChanges,
  reviewflowPrChangesRequested,
  reviewflowPrFailureParts,
  reviewflowPrFlowDate,
  reviewflowPrOwners,
  reviewflowPrProgress,
} from "@reviewflow/sdk";
import type {
  PullRequestRef,
  ReviewflowBoardPr,
  ReviewflowFailurePart,
  ReviewflowRowContext,
} from "@reviewflow/sdk";
import {
  AccentScope,
  Button,
  ExternalLinkText,
  PressableListItem,
  Text,
  View,
} from "alouette";
import { Fragment } from "react";
import type { ReactNode } from "react";
import type { GestureResponderEvent } from "react-native";
import { linkInRow } from "../components/link-in-row.ts";
import { PersonAvatar } from "../components/pull-request-conversation-person.tsx";
import type { ReviewRequestAction } from "../components/review-request-actions.tsx";
import { ReviewRequestActions } from "../components/review-request-actions.tsx";
import { isSafeUrl } from "../markdown-github/safe-url.ts";

/**
 * Following a link from inside the pressable row must not also press the row.
 */
const stopRowPress = (event: GestureResponderEvent): void => {
  event.stopPropagation();
};

export function PullRequestMetaSeparator(): ReactNode {
  return <Text className="text-xs text-muted">·</Text>;
}

const metaSeparator = <PullRequestMetaSeparator />;

export interface PullRequestRowFrameProps {
  ariaLabel: string;
  onPress: () => void;
  /** leads the row, e.g. the author's */
  avatar?: ReactNode;
  /** the meta line's items, joined with `PullRequestMetaSeparator` */
  meta: ReactNode;
  title: string;
  /** beside the title, e.g. who it waits on */
  titleAside?: ReactNode;
  /** under the title */
  children?: ReactNode;
  /** the row's own buttons, which take their press for themselves */
  actions?: ReactNode;
}

/**
 * The layout every pull request row shares, whatever its source: an avatar, and
 * beside it a meta line, the title, then what the source adds.
 */
export function PullRequestRowFrame({
  ariaLabel,
  onPress,
  avatar,
  meta,
  title,
  titleAside,
  children,
  actions,
}: PullRequestRowFrameProps): ReactNode {
  return (
    <PressableListItem
      // a link row would nest the action's button inside it
      role={actions === undefined ? "link" : "listitem"}
      aria-label={ariaLabel}
      actions={actions}
      onPress={onPress}
    >
      <View className="min-w-0 flex-row items-start gap-sm">
        {avatar}
        <View className="min-w-0 flex-1 gap-xxs">
          <View className="flex-row flex-wrap items-center gap-xs">{meta}</View>
          <View className="flex-row flex-wrap items-baseline gap-xs">
            <Text className="font-body-bold">{title}</Text>
            {titleAside}
          </View>
          {children}
        </View>
      </View>
    </PressableListItem>
  );
}

const statusSeparator = <Text className="text-sm text-muted">·</Text>;

/** What a row's extra slot is told about the row it sits in. */
export interface BoardRowInfo {
  pr: ReviewflowBoardPr;
  bucketKey: string;
  groupKey: string;
}

export interface PullRequestRowProps {
  row: BoardRowInfo;
  viewer: string | null;
  onOpenPullRequest: (ref: PullRequestRef) => void;
  /** Extra content under the status line (an app's own badges, say). */
  renderRowExtra?: (row: BoardRowInfo) => ReactNode;
  /** Shows the Start review button; must reject on failure, the button renders the message. */
  onStartReview?: (ref: PullRequestRef) => Promise<void>;
  /** Shows the Review changes button. */
  onReviewChanges?: (ref: PullRequestRef) => void;
  /** Shows the Merge button; it asks to confirm. */
  onMerge?: () => void;
  /** Shows the Re-request review button; it asks to confirm. */
  onRequestReview?: () => void;
  /** Shows the Decline button, a link to where the review is declined. */
  declineHref?: string | null;
}

interface ConfirmedActionButtonProps {
  /** `owner/repo#1`, to name the button: the rows all have the same */
  pullRequest: string;
  onPress: () => void;
}

function MergeButton({
  pullRequest,
  onPress,
}: ConfirmedActionButtonProps): ReactNode {
  return (
    <Button
      text="Merge"
      aria-label={`Merge ${pullRequest}`}
      accent="success"
      size="sm"
      onPress={(event) => {
        stopRowPress(event);
        onPress();
      }}
    />
  );
}

function RequestReviewButton({
  pullRequest,
  onPress,
}: ConfirmedActionButtonProps): ReactNode {
  return (
    <Button
      text="Re-request review"
      aria-label={`Re-request review on ${pullRequest}`}
      size="sm"
      onPress={(event) => {
        stopRowPress(event);
        onPress();
      }}
    />
  );
}

/**
 * `owner/repo#n`, reviewflow's status links, the size of the change and the
 * flow date. No GitHub link: the row opens the app's pull request screen,
 * which carries Open on GitHub itself.
 */
function MetaLine({ pr }: { pr: ReviewflowBoardPr }): ReactNode {
  const flowDate = reviewflowPrFlowDate(pr);

  return (
    <>
      <Text className="font-mono text-xs text-muted">
        {`${pr.ownerRepo}#${String(pr.number)}`}
      </Text>
      {pr.statusLinks.map((link) => (
        <Fragment key={link.name}>
          {metaSeparator}
          {isSafeUrl(link.url) ? (
            <ExternalLinkText
              size="sm"
              icon={null}
              href={link.url}
              text={link.label}
              aria-label={`Open ${link.label}`}
              className={linkInRow}
              onPress={stopRowPress}
            />
          ) : (
            <Text className="text-xs text-muted">{link.label}</Text>
          )}
        </Fragment>
      ))}
      {pr.changes === null ? null : (
        <>
          {metaSeparator}
          <Text className="text-xs text-muted">
            {formatPrChanges(pr.changes)}
          </Text>
        </>
      )}
      {flowDate === null ? null : (
        <>
          {metaSeparator}
          <Text className="text-xs text-muted">{flowDate}</Text>
        </>
      )}
    </>
  );
}

const checkUrlProtocols = ["http:", "https:"];

function FailurePart({ part }: { part: ReviewflowFailurePart }): ReactNode {
  if (typeof part === "string") return part;
  if (part.url === null || !isSafeUrl(part.url, checkUrlProtocols)) {
    return part.name;
  }
  return (
    <ExternalLinkText
      size="sm"
      icon={null}
      href={part.url}
      text={part.name}
      aria-label={`Open check ${part.name}`}
      onPress={stopRowPress}
    />
  );
}

/**
 * reviewflow's own status line: what blocks the merge in danger, changes
 * requested in warning, the rest muted. Absent when reviewflow has nothing to
 * say, so a quiet pull request keeps a short card.
 */
function StatusLine({
  pr,
  context,
}: {
  pr: ReviewflowBoardPr;
  context: ReviewflowRowContext;
}): ReactNode {
  const failureParts = reviewflowPrFailureParts(pr);
  const hasFailure = failureParts.length > 0;
  const changesRequested = reviewflowPrChangesRequested(pr, context.viewer);
  const progress = reviewflowPrProgress(pr, context);
  if (!hasFailure && changesRequested === null && progress === null) {
    return null;
  }

  return (
    <View className="flex-row flex-wrap items-baseline gap-xs">
      {hasFailure ? (
        <AccentScope accent="danger">
          <Text className="text-sm font-body-bold text-accent">
            {failureParts.map((part, index) => (
              // oxlint-disable-next-line react/no-array-index-key -- two checks can share a name
              <FailurePart key={index} part={part} />
            ))}
          </Text>
        </AccentScope>
      ) : null}
      {hasFailure && changesRequested !== null ? statusSeparator : null}
      {changesRequested === null ? null : (
        <AccentScope accent="warning">
          <Text className="text-sm text-accent">{changesRequested}</Text>
        </AccentScope>
      )}
      {(hasFailure || changesRequested !== null) && progress !== null
        ? statusSeparator
        : null}
      {progress === null ? null : (
        <Text className="text-sm text-muted">{progress}</Text>
      )}
    </View>
  );
}

/**
 * One pull request of a reviewflow bucket. Pressing hands its ref to
 * `onOpenPullRequest`; the links of its meta line do not press it.
 */
export function PullRequestRow({
  row,
  viewer,
  onOpenPullRequest,
  renderRowExtra,
  onStartReview,
  onReviewChanges,
  onMerge,
  onRequestReview,
  declineHref = null,
}: PullRequestRowProps): ReactNode {
  const { pr } = row;
  const ref: PullRequestRef = { ownerRepo: pr.ownerRepo, number: pr.number };
  const context: ReviewflowRowContext = {
    bucketKey: row.bucketKey,
    groupKey: row.groupKey,
    viewer,
  };
  const owners = reviewflowPrOwners(pr, viewer);
  const extra = renderRowExtra?.(row);
  const actions = ((): ReactNode => {
    const name = `${pr.ownerRepo}#${String(pr.number)}`;
    if (onMerge !== undefined) {
      return <MergeButton pullRequest={name} onPress={onMerge} />;
    }
    if (onRequestReview !== undefined) {
      return (
        <RequestReviewButton pullRequest={name} onPress={onRequestReview} />
      );
    }
    const action = ((): ReviewRequestAction | null => {
      if (onStartReview !== undefined) return "startReview";
      return onReviewChanges === undefined ? null : "reviewChanges";
    })();
    if (action === null && declineHref === null) return undefined;
    return (
      <ReviewRequestActions
        pullRequest={name}
        action={action}
        decline={declineHref === null ? null : { href: declineHref }}
        onStartReview={async () => {
          await onStartReview?.(ref);
        }}
        onReviewChanges={() => {
          onReviewChanges?.(ref);
        }}
      />
    );
  })();

  return (
    <PullRequestRowFrame
      ariaLabel={`Open ${pr.ownerRepo}#${String(pr.number)} ${pr.title}`}
      avatar={
        <PersonAvatar
          person={
            pr.author === null
              ? null
              : { login: pr.author, avatarUrl: pr.authorAvatarUrl }
          }
        />
      }
      meta={<MetaLine pr={pr} />}
      title={pr.title}
      titleAside={
        owners === null ? null : (
          <Text className="text-sm text-muted">{owners}</Text>
        )
      }
      actions={actions}
      onPress={() => {
        onOpenPullRequest(ref);
      }}
    >
      <StatusLine pr={pr} context={context} />
      {extra === undefined || extra === null ? null : extra}
    </PullRequestRowFrame>
  );
}
