import { LinkText, View } from "alouette";
import type { ReactNode } from "react";

/** To the public page of the app, which is out of the signed in routes. */
export const desktopHref = "/desktop";

/** Where a setting names the app, for who does not have it yet. */
export function DesktopAppLink(): ReactNode {
  return (
    <View className="flex-row">
      <LinkText size="sm" href={desktopHref} text="Get the reviewflow app" />
    </View>
  );
}
