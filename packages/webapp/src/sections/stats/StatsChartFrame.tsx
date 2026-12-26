import { ErrorMessage, View } from "alouette";
import type { ReactNode } from "react";

interface StatsChartFrameProps {
  /** `undefined`: not read yet */
  children: ReactNode | undefined;
  /** stands in for the charts while nothing is read */
  skeleton: ReactNode;
  /** a read failed: with charts, they show the last one that did not */
  errorMessage: string | undefined;
  /** another read is on its way: the charts are the ones it replaces, kept in place */
  refreshing: boolean;
}

export function StatsChartFrame({
  children,
  skeleton,
  errorMessage,
  refreshing,
}: StatsChartFrameProps): ReactNode {
  if (children === undefined) {
    return errorMessage ? (
      <ErrorMessage>{errorMessage}</ErrorMessage>
    ) : (
      <View role="status" aria-label="Loading stats" className="gap-m">
        {skeleton}
      </View>
    );
  }

  return (
    <View className="gap-m">
      {errorMessage ? <ErrorMessage>{errorMessage}</ErrorMessage> : null}
      <View
        aria-busy={refreshing}
        className={`gap-m transition-opacity duration-fast ${refreshing ? "opacity-60" : ""}`}
      >
        {children}
      </View>
    </View>
  );
}
