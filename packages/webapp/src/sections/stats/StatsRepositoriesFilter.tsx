import { Button, Checkbox, CheckboxGroup, DecisionBar, Modal } from "alouette";
import { BookBookmarkRegularIcon } from "alouette-icons/phosphor-icons/BookBookmark";
import type { ReactNode } from "react";
import { useState } from "react";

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
 * selection opens a new query, so it is applied once, on leaving the dialog.
 */
export function StatsRepositoriesFilter({
  repositories,
  selected,
  onSelectedChange,
}: StatsRepositoriesFilterProps): ReactNode {
  const [visible, setVisible] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  if (repositories.length === 0) return null;

  const close = (): void => {
    setVisible(false);
  };
  const apply = (next: string[]): void => {
    onSelectedChange(next);
    close();
  };

  return (
    <>
      <Button
        text={formatSelection(selected)}
        icon={<BookBookmarkRegularIcon />}
        size="sm"
        variant={selected.length === 0 ? "outlined" : "tonal"}
        accent={selected.length === 0 ? "neutral" : "brand"}
        onPress={() => {
          setPicked([...selected]);
          setVisible(true);
        }}
      />
      <Modal
        visible={visible}
        title="Repositories"
        footer={
          <DecisionBar
            alternative={
              <Button
                accent="neutral"
                text="All repositories"
                onPress={() => {
                  apply([]);
                }}
              />
            }
            primary={
              <Button
                text="Apply"
                onPress={() => {
                  apply(picked);
                }}
              />
            }
            onDismiss={close}
          />
        }
        onClose={close}
      >
        <CheckboxGroup
          aria-label="Repositories"
          className="self-stretch"
          values={picked}
          onValuesChange={setPicked}
        >
          {repositories.map((name) => (
            <Checkbox key={name} value={name} label={name} />
          ))}
        </CheckboxGroup>
      </Modal>
    </>
  );
}
