import { Button, FilterableSelect, IconButton, View } from "alouette";
import { BookBookmarkRegularIcon } from "alouette-icons/phosphor-icons/BookBookmark";
import { XRegularIcon } from "alouette-icons/phosphor-icons/X";
import type { ReactNode } from "react";

const formatSelection = (selected: readonly string[]): string => {
  const [first, ...others] = selected;
  if (first === undefined) return "Repositories";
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
          <Button
            text={formatSelection(selected)}
            icon={<BookBookmarkRegularIcon />}
            size="sm"
            variant={selected.length === 0 ? "outlined" : "tonal"}
            accent={selected.length === 0 ? "neutral" : "brand"}
            {...triggerProps}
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
