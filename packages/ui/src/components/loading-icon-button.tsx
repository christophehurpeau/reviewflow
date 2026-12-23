import type { IconButtonProps } from "alouette";
import { IconButton, IndeterminateCircularProgress, View } from "alouette";
import type { ReactNode } from "react";

/** Keeps the button's glyph slot empty, for the ring drawn over it. */
function NoGlyph(): ReactNode {
  return null;
}

export interface LoadingIconButtonProps extends IconButtonProps {
  loading: boolean;
  /** the order of magnitude the loading should take, which paces the ring */
  expectedDurationMs: number;
}

/**
 * An `IconButton` whose glyph gives way to a progress ring while what it
 * started runs. Not disabled meanwhile, so it keeps the focus, but a press does
 * nothing.
 *
 * TODO remove once https://github.com/christophehurpeau/alouette/issues/562
 * gives alouette's `IconButton` a loading state.
 */
export function LoadingIconButton({
  loading,
  expectedDurationMs,
  icon,
  onPress,
  ...props
}: LoadingIconButtonProps): ReactNode {
  return (
    <View>
      <IconButton
        {...props}
        icon={loading ? <NoGlyph /> : icon}
        aria-busy={loading}
        onPress={loading ? undefined : onPress}
      />
      {loading ? (
        <View className="pointer-events-none absolute inset-0 flex-center">
          <IndeterminateCircularProgress
            loading
            expectedDurationMs={expectedDurationMs}
            size="xs"
          />
        </View>
      ) : null}
    </View>
  );
}
