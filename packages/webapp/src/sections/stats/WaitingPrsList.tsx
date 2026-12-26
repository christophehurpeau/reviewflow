import type { PrSummary, WaitingPr, WaitingPrs } from "@reviewflow/modules";
import { formatPrDelay, getPrWaitMs } from "@reviewflow/modules";
import {
  EmptyState,
  HeldListItem,
  ListHoldScope,
  PressableListItem,
  Text,
  View,
  useHeldList,
} from "alouette";
import { CheckCircleRegularIcon } from "alouette-icons/phosphor-icons/CheckCircle";
import type { ReactNode } from "react";
import { PrRow } from "#/components/pr-row.tsx";
import { SkeletonList } from "#/components/skeleton.tsx";
import { StatsChartFrame } from "./StatsChartFrame.tsx";
import { StatsHeadline } from "./StatsHeadline.tsx";

interface WaitingPrRowsProps {
  prs: readonly WaitingPr[];
  now: Date;
  currentUserLogin: string | undefined;
  onSelectPr: (pr: PrSummary) => void;
}

function WaitingPrRows({
  prs,
  now,
  currentUserLogin,
  onSelectPr,
}: WaitingPrRowsProps): ReactNode {
  const entries = useHeldList({ items: prs, keyOf: ({ _id }) => _id });

  return (
    <View role="list" className="gap-xs">
      {entries.map((entry) => {
        const pr = entry.item;
        return (
          <HeldListItem key={entry.key} entry={entry}>
            <PressableListItem
              role="listitem"
              aria-label={`Open ${pr.orgLogin}/${pr.repoName}#${pr.number} ${pr.title}`}
              onPress={() => {
                onSelectPr(pr);
              }}
            >
              <View className="flex-1 gap-xs">
                <Text className="font-body-bold text-sm">
                  {`Waiting for ${formatPrDelay(getPrWaitMs(pr, now))}`}
                </Text>
                <PrRow pr={pr} currentUserLogin={currentUserLogin} />
              </View>
            </PressableListItem>
          </HeldListItem>
        );
      })}
    </View>
  );
}

const formatNotListed = ({
  prs,
  total,
  notReadable,
}: WaitingPrs): string | undefined => {
  const readable = total - notReadable;
  return (
    [
      readable > prs.length
        ? `Showing the ${prs.length} longest of ${readable}.`
        : undefined,
      notReadable > 0
        ? `${notReadable} ${notReadable === 1 ? "is" : "are"} in repositories GitHub does not show you.`
        : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined
  );
};

interface WaitingPrsListProps {
  /** `undefined`: not read yet, or nothing in scope */
  waiting: WaitingPrs | undefined;
  isRead: boolean;
  now: Date;
  /** a read failed: with a list, it is the last one read */
  errorMessage?: string;
  /** another read is on its way: the list is the one it replaces, kept in place */
  refreshing?: boolean;
  currentUserLogin?: string;
  onSelectPr: (pr: PrSummary) => void;
}

/** The open pull requests nobody started to review, the longest waiting first. */
export function WaitingPrsList({
  waiting,
  isRead,
  now,
  errorMessage,
  refreshing = false,
  currentUserLogin,
  onSelectPr,
}: WaitingPrsListProps): ReactNode {
  const total = waiting?.total ?? 0;
  const notListed = waiting && formatNotListed(waiting);

  return (
    <StatsChartFrame
      skeleton={<SkeletonList rows={3} />}
      errorMessage={errorMessage}
      refreshing={refreshing}
    >
      {isRead ? (
        <ListHoldScope className="gap-m">
          {total === 0 ? (
            <EmptyState
              icon={<CheckCircleRegularIcon />}
              title="No pull request waits for a first review"
            />
          ) : (
            <StatsHeadline
              value={total.toLocaleString("en-US")}
              label={`pull ${total === 1 ? "request waits" : "requests wait"} for a first review`}
            />
          )}
          <WaitingPrRows
            prs={waiting?.prs ?? []}
            now={now}
            currentUserLogin={currentUserLogin}
            onSelectPr={onSelectPr}
          />
          {notListed ? (
            <Text className="text-sm text-muted">{notListed}</Text>
          ) : null}
        </ListHoldScope>
      ) : undefined}
    </StatsChartFrame>
  );
}
