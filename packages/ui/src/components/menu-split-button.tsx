import type { AccentOrNeutral, ButtonState } from "alouette";
import { Button, Icon, Menu, PressableBox, View } from "alouette";
import { CaretDownRegularIcon } from "alouette-icons/phosphor-icons/CaretDown";
import type { ReactNode } from "react";

export interface MenuSplitButtonProps {
  text: string;
  /** names the group, the caret and the menu */
  menuLabel: string;
  accent: AccentOrNeutral;
  onPress: () => void;
  /** the main button's state; the caret is disabled while it is set */
  state?: ButtonState;
  expectedDurationMs?: number;
  /** `MenuItem`s, each run when picked */
  children: ReactNode;
}

/**
 * A tonal `sm` button joined to a caret, drawn as alouette's `SplitButton`,
 * whose menu runs its items when picked, where `SplitButton` only selects.
 *
 * TODO: replace with alouette's component once it ships one
 * (https://github.com/christophehurpeau/alouette/issues/529). The classes
 * are copied from `SplitButton`'s, which alouette does not export.
 */
export function MenuSplitButton({
  text,
  menuLabel,
  accent,
  onPress,
  state,
  expectedDurationMs,
  children,
}: MenuSplitButtonProps): ReactNode {
  const isCaretDisabled = state !== undefined;

  return (
    <View
      role="group"
      aria-label={menuLabel}
      className={`flex-row items-stretch self-start rounded-full ${isCaretDisabled ? "" : "shadow-s"}`}
    >
      <Button
        text={text}
        accent={accent}
        variant="tonal"
        size="sm"
        state={state}
        expectedDurationMs={expectedDurationMs}
        raised={false}
        withFocusVisibleOutline="inset"
        className="rounded-r-none"
        onPress={onPress}
      />
      <Menu
        label={menuLabel}
        render={(trigger) => (
          <PressableBox
            aria-label={menuLabel}
            accent={accent}
            variant="tonal"
            disabled={isCaretDisabled}
            raised={false}
            withFocusVisibleOutline="inset"
            className="flex-center min-h-control-sm min-w-control-sm rounded-full rounded-l-none border-l border-border-muted pl-xxs pr-xs"
            {...trigger}
          >
            <Icon
              icon={<CaretDownRegularIcon />}
              size={16}
              className={
                isCaretDisabled ? "text-disabled-sharp" : "text-on-tonal"
              }
            />
          </PressableBox>
        )}
      >
        {children}
      </Menu>
    </View>
  );
}
