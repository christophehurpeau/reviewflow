import type { MenuTriggerParams } from "alouette";
import { FilterableSelect, IconButton, View } from "alouette";
import { BookBookmarkRegularIcon } from "alouette-icons/phosphor-icons/BookBookmark";
import { XRegularIcon } from "alouette-icons/phosphor-icons/X";
import type { ReactNode } from "react";
import { CompactFilterChip } from "#/components/compact-filter-chip.tsx";

const formatSelection = (selected: readonly string[]): string | undefined => {
  const [first, ...others] = selected;
  if (first === undefined) return undefined;
  return others.length === 0 ? first : `${selected.length} repositories`;
};

interface StatsRepositoriesFilterProps {
  /** names of the repositories of the account */
  repositories: readonly string[];
  /** none: every repository */
  selected: readonly string[];
  onSelectedChange: (selected: string[]) => void;
}

/**
 * Several repositories are picked before any is counted: each change of the
 * selection opens a new query, so it is applied once, as the panel closes.
 */
export function StatsRepositoriesFilter({
  repositories,
  selected,
  onSelectedChange,
}: StatsRepositoriesFilterProps): ReactNode {
  if (repositories.length === 0) return null;

  return (
    <View className="flex-row items-center gap-xxs">
      <FilterableSelect
        multiple
        applyOn="close"
        aria-label="Repositories"
        filterPlaceholder="Filter repositories"
        emptyLabel="No repository matches"
        options={repositories.map((name) => ({ label: name, value: name }))}
        values={selected}
        render={(triggerProps) => (
          <CompactFilterChip
            // alouette types the chip for a Menu's trigger only, though it spreads
            // the "dialog" aria-haspopup of a FilterableSelect as is
            {...(triggerProps as unknown as MenuTriggerParams)}
            label="Repositories"
            value={formatSelection(selected)}
            placeholder="All"
            icon={<BookBookmarkRegularIcon />}
          />
        )}
        onValuesChange={onSelectedChange}
      />
      {selected.length === 0 ? null : (
        <IconButton
          variant="soft"
          size="sm"
          icon={<XRegularIcon />}
          aria-label="Show all repositories"
          onPress={() => {
            onSelectedChange([]);
          }}
        />
      )}
    </View>
  );
}
