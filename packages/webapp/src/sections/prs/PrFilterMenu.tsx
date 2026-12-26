import type { SVGIconElement, SelectOption } from "alouette";
import { Menu, MenuItem } from "alouette";
import type { ReactNode } from "react";
import { CompactFilterChip } from "#/components/compact-filter-chip.tsx";

interface PrFilterMenuProps {
  label: string;
  /** names the "no filter" row */
  allLabel: string;
  icon: SVGIconElement;
  options: SelectOption[];
  value: string | undefined;
  onValueChange: (value: string | undefined) => void;
}

/** A chip naming the filter over its value, opening the choices. */
export function PrFilterMenu({
  label,
  allLabel,
  icon,
  options,
  value,
  onValueChange,
}: PrFilterMenuProps): ReactNode {
  if (options.length === 0) return null;

  const selectedLabel =
    options.find((option) => option.value === value)?.label ?? value;

  return (
    <Menu
      label={label}
      align="start"
      render={(triggerProps) => (
        <CompactFilterChip
          {...triggerProps}
          label={label}
          value={selectedLabel}
          placeholder="Any"
          icon={icon}
        />
      )}
    >
      <MenuItem
        label={allLabel}
        checked={value === undefined}
        onPress={() => {
          onValueChange(undefined);
        }}
      />
      {options.map((option) => (
        <MenuItem
          key={option.value}
          label={option.label}
          checked={option.value === value}
          onPress={() => {
            onValueChange(option.value);
          }}
        />
      ))}
    </Menu>
  );
}
