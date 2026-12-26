import type { FilterMenuChipProps } from "alouette";
import { DensityScope, FilterMenuChip } from "alouette";
import type { ReactNode } from "react";

/** The chip in the height of a `sm` button, which it has no size for. */
export function CompactFilterChip(props: FilterMenuChipProps): ReactNode {
  return (
    <DensityScope density="compact">
      <FilterMenuChip {...props} className="gap-xxs pl-sm pr-xs" />
    </DensityScope>
  );
}
