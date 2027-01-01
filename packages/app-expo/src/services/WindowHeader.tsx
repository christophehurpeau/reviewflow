import type { AppHeaderProps } from "alouette";
import { AppHeader, View } from "alouette";
import type { ReactNode } from "react";
import { desktopBridge } from "./desktopBridge.ts";

interface WindowHeaderProps extends Omit<AppHeaderProps, "className"> {
  /** the window buttons are over the page: see `useMacTitleBar` */
  titleBar: boolean;
}

/**
 * The header of the app. Without a title bar it is also where the window is
 * moved from, and it leaves the window buttons their room (see `global.css`).
 */
export function WindowHeader({
  titleBar,
  brand,
  ...props
}: WindowHeaderProps): ReactNode {
  if (!titleBar) return <AppHeader brand={brand} {...props} />;
  return (
    <AppHeader
      className="window-title-bar"
      brand={
        <View className="flex-row items-center">
          <View aria-hidden className="window-buttons-space" />
          {brand}
        </View>
      }
      {...props}
    />
  );
}

/**
 * Moves the window from its top edge, where no header is rendered. Nothing
 * outside the macOS app.
 */
export function WindowDragStrip(): ReactNode {
  if (desktopBridge()?.platform !== "darwin") return null;
  return <View aria-hidden className="window-drag-strip" />;
}
