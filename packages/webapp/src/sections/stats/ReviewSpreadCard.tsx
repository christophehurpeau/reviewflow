import type { ReviewLoad, ReviewSpread } from "@reviewflow/modules";
import {
  countReviewersOfHalf,
  formatPrShare,
  formatReviews,
  minSpreadReviewers,
} from "@reviewflow/modules";
import { Box, Text, Tooltip, View } from "alouette";
import type { ReactNode } from "react";
import { StatsHeadline } from "./StatsHeadline.tsx";

const viewerFill = "bg-chart-review";
const otherFill = "bg-chart-other";

interface SpreadLegendItemProps {
  fill: string;
  text: string;
}

function SpreadLegendItem({ fill, text }: SpreadLegendItemProps): ReactNode {
  return (
    <View className="flex-row items-center gap-xs">
      <View className={`size-[10px] rounded-[2px] ${fill}`} />
      <Text className="text-sm text-muted">{text}</Text>
    </View>
  );
}

interface SpreadBarProps {
  spread: ReviewSpread;
  total: number;
  summary: string;
}

/** One part per reviewer, the largest first: even parts are an even load. */
function SpreadBar({
  spread: { counts, viewerIndex },
  total,
  summary,
}: SpreadBarProps): ReactNode {
  return (
    <View
      role="img"
      aria-label={summary}
      className="h-[28px] flex-row gap-[2px] overflow-hidden rounded-[4px]"
    >
      {counts.map((count, index) => {
        const isViewer = index === viewerIndex;
        return (
          <Tooltip
            // oxlint-disable-next-line react/no-array-index-key -- nobody is named: a part is its rank
            key={index}
            describes={false}
            content={`${isViewer ? "You: " : ""}${formatReviews(count)}, ${formatPrShare({ count, total })}`}
            render={({ onPointerEnter, onPointerLeave }) => (
              <View
                testID="review-spread-part"
                className={`basis-0 transition-opacity duration-fast hover:opacity-70 ${isViewer ? viewerFill : otherFill}`}
                style={{ flexGrow: count }}
                onPointerEnter={onPointerEnter}
                onPointerLeave={onPointerLeave}
              />
            )}
          />
        );
      })}
    </View>
  );
}

interface ReviewSpreadCardProps {
  load: ReviewLoad;
}

/** Whether the same few people carry the reviews, without saying who. */
export function ReviewSpreadCard({ load }: ReviewSpreadCardProps): ReactNode {
  const { scope, reviews, reviewers, members, spread } = load;
  if (scope === "me" || reviews === 0) return null;

  if (!spread) {
    return (
      <Box className="surface surface-sm md:surface-md">
        <Text className="text-muted">
          {`How the reviews are shared is shown from ${minSpreadReviewers} reviewers on, so that nobody can be told apart.`}
        </Text>
      </Box>
    );
  }

  const people = scope === "team" ? (members ?? reviewers) : reviewers;
  const value = `${countReviewersOfHalf(spread.counts)} of ${people}`;
  const label = `${scope === "team" ? "members" : "reviewers"} made half of the reviews`;
  const viewerCount =
    spread.viewerIndex === undefined
      ? undefined
      : spread.counts[spread.viewerIndex];

  return (
    <Box className="surface surface-sm gap-m md:surface-md">
      <StatsHeadline value={value} label={label} />
      <SpreadBar
        spread={spread}
        total={reviews}
        summary={`${value} ${label}`}
      />
      {viewerCount === undefined ? null : (
        <View className="flex-row flex-wrap gap-x-m gap-y-xxs">
          <SpreadLegendItem
            fill={viewerFill}
            text={`You, ${formatPrShare({ count: viewerCount, total: reviews })}`}
          />
          <SpreadLegendItem
            fill={otherFill}
            text={`${reviewers - 1} others, ${formatPrShare({ count: reviews - viewerCount, total: reviews })}`}
          />
        </View>
      )}
    </Box>
  );
}
