import type {
  PrCycleStep,
  PrCycleTimesSeries,
  PrSize,
} from "@reviewflow/modules";
import { formatPrDelay, prSizeMaxLines, prSizes } from "@reviewflow/modules";
import { Box, Text, View } from "alouette";
import type { ReactNode } from "react";

const sizeLabels: Record<PrSize, string> = {
  small: `≤ ${prSizeMaxLines.small}`,
  medium: `≤ ${prSizeMaxLines.medium}`,
  large: `> ${prSizeMaxLines.medium}`,
};

const stepLabels: Record<PrCycleStep, string> = {
  firstReview: "To first review",
  approval: "To approval",
  merge: "To merge",
  mergeAfterApproval: "Approval to merge",
};

const cellClassName = "w-[64px] text-right text-sm md:w-[96px]";

interface SizeRowProps {
  label: string;
  /** in the order of `prSizes` */
  cells: string[];
  isHeader?: boolean;
}

function SizeRow({ label, cells, isHeader = false }: SizeRowProps): ReactNode {
  return (
    <View role="row" className="flex-row items-baseline gap-xs">
      <Text
        role={isHeader ? "columnheader" : "rowheader"}
        className="flex-1 text-sm text-muted"
      >
        {label}
      </Text>
      {cells.map((cell, index) => (
        <Text
          key={prSizes[index]}
          role={isHeader ? "columnheader" : "cell"}
          className={
            isHeader
              ? `${cellClassName} text-muted`
              : `${cellClassName} font-body-bold`
          }
        >
          {cell}
        </Text>
      ))}
    </View>
  );
}

interface PrCycleTimesBySizeProps {
  series: readonly PrCycleTimesSeries[];
}

/** The medians per size: whether smaller pull requests go faster here. */
export function PrCycleTimesBySize({
  series,
}: PrCycleTimesBySizeProps): ReactNode {
  const merge = series.find(({ step }) => step === "merge");
  if (!merge || Object.keys(merge.bySize).length === 0) return null;

  return (
    <Box
      role="table"
      aria-label="Median times by lines changed"
      className="surface surface-sm gap-xs md:surface-md"
    >
      <SizeRow
        isHeader
        label="Lines changed"
        cells={prSizes.map((size) => sizeLabels[size])}
      />
      {series.map(({ step, bySize }) => (
        <SizeRow
          key={step}
          label={stepLabels[step]}
          cells={prSizes.map((size) => {
            const delay = bySize[size];
            return delay ? formatPrDelay(delay.medianMs) : "–";
          })}
        />
      ))}
      <SizeRow
        label="Pull requests"
        cells={prSizes.map((size) =>
          (merge.bySize[size]?.count ?? 0).toLocaleString("en-US"),
        )}
      />
    </Box>
  );
}
