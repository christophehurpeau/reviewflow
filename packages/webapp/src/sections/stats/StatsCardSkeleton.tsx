import { Box, View } from "alouette";
import type { ReactNode } from "react";

/** A card with a headline over a plot, not read yet. */
export function StatsCardSkeleton(): ReactNode {
  return (
    <Box className="surface surface-sm gap-m md:surface-md">
      <View className="skeleton h-[32px] w-[220px]" />
      <View className="skeleton h-[148px]" />
    </Box>
  );
}
