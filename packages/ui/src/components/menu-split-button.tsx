import type { AccentOrNeutral, MessageProps } from "alouette";
import { Button, ErrorMessage, Icon, Menu, PressableBox, View } from "alouette";
import { CaretDownRegularIcon } from "alouette-icons/phosphor-icons/CaretDown";
import type { ReactNode } from "react";
import { errorToMessage } from "../services/errorToMessage.ts";
import type { MenuSplitActionStatus } from "./use-menu-split-action.ts";

export interface MenuSplitButtonProps {
  text: string;
  /** the main button's name, when its text is not enough */
  "aria-label"?: string;
  /** names the group, the caret and the menu */
  menuLabel: string;
  accent: AccentOrNeutral;
  onPress: () => void;
  /**
   * From `useMenuSplitAction`: its state is the main button's, and disables
   * the caret while set; its error shows under the group.
   */
  status: MenuSplitActionStatus;
  /** "flat" when the button sits inside a raised surface */
  errorMessageVariant?: MessageProps["variant"];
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
  "aria-label": ariaLabel,
  menuLabel,
  accent,
  onPress,
  status: { state, error, onDismissError },
  errorMessageVariant,
  expectedDurationMs,
  children,
}: MenuSplitButtonProps): ReactNode {
  const isCaretDisabled = state !== undefined;

  return (
    <View className="shrink gap-xs">
      <View
        role="group"
        aria-label={menuLabel}
        className={`flex-row items-stretch self-start rounded-full ${isCaretDisabled ? "" : "shadow-s"}`}
      >
        <Button
          text={text}
          aria-label={ariaLabel}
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
      {error === null ? null : (
        <ErrorMessage
          size="sm"
          variant={errorMessageVariant}
          dismissIconAriaLabel="Dismiss the error"
          onDismiss={onDismissError}
        >
          {errorToMessage(error)}
        </ErrorMessage>
      )}
    </View>
  );
}
