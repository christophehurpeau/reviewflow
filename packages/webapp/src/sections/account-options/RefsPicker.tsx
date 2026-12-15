import { Badge, FilterableSelect, IconButton, Text, View } from "alouette";
import { XRegularIcon } from "alouette-icons/phosphor-icons/X";
import type { ReactNode } from "react";

/** a repository or a team, matched by id */
export interface PickableRef {
  id: number;
  name: string;
}

interface PickedRefNameProps {
  name: string;
  flag: string | undefined;
}

function PickedRefName({ name, flag }: PickedRefNameProps): ReactNode {
  return (
    <View className="shrink flex-row flex-wrap items-center gap-xs">
      <Text className="font-body">{name}</Text>
      {flag ? (
        <Badge accent="warning" variant="outlined" size="sm">
          {flag}
        </Badge>
      ) : null}
    </View>
  );
}

interface RefsPickerProps<Ref extends PickableRef> {
  /** what can be added */
  options: Ref[];
  value: Ref[];
  onChange: (value: Ref[]) => void;
  /** a short state shown beside a picked ref, such as "archived" */
  flagOf?: (ref: Ref) => string | undefined;
  emptyText: string;
  addPlaceholder: string;
  filterPlaceholder: string;
  invalid?: boolean;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

/**
 * Several refs picked from a list that can hold hundreds of entries: the
 * picked ones are listed, the others added through a filterable select.
 */
export function RefsPicker<Ref extends PickableRef>({
  options,
  value,
  onChange,
  flagOf,
  emptyText,
  addPlaceholder,
  filterPlaceholder,
  invalid,
  "aria-labelledby": ariaLabelledby,
  "aria-describedby": ariaDescribedby,
}: RefsPickerProps<Ref>): ReactNode {
  const pickedIds = new Set(value.map(({ id }) => id));
  const addable = options.filter(({ id }) => !pickedIds.has(id));

  return (
    <View className="gap-xs">
      {value.length === 0 ? (
        <Text className="text-sm text-muted">{emptyText}</Text>
      ) : (
        <View className="gap-xxs">
          {value.map((ref) => (
            <View
              key={ref.id}
              className="flex-row items-center justify-between gap-sm"
            >
              <PickedRefName name={ref.name} flag={flagOf?.(ref)} />
              <IconButton
                variant="soft"
                size="sm"
                icon={<XRegularIcon />}
                aria-label={`Remove ${ref.name}`}
                onPress={() => {
                  onChange(value.filter(({ id }) => id !== ref.id));
                }}
              />
            </View>
          ))}
        </View>
      )}
      <FilterableSelect
        aria-labelledby={ariaLabelledby}
        aria-describedby={ariaDescribedby}
        invalid={invalid}
        disabled={addable.length === 0}
        placeholder={addPlaceholder}
        filterPlaceholder={filterPlaceholder}
        options={addable.map(({ id, name }) => ({
          label: name,
          value: String(id),
        }))}
        value=""
        onValueChange={(picked) => {
          const ref = addable.find(({ id }) => String(id) === picked);
          if (ref) onChange([...value, ref]);
        }}
      />
    </View>
  );
}
