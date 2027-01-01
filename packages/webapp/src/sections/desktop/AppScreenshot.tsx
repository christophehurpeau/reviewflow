import { View, twMerge, useCurrentMode } from "alouette";
import type { ReactNode } from "react";
import { Image, Platform } from "react-native";
import { serverUrl } from "#/services/serverUrl.ts";
import type { Screenshot } from "./screenshots.ts";
import { screenshotPath } from "./screenshots.ts";

interface AppScreenshotProps {
  screenshot: Screenshot;
  /** seen without scrolling: not to be loaded last */
  eager?: boolean;
  /** of the frame: a height crops the bottom of the picture */
  className?: string;
  /** of the picture: a width over the frame's crops its right side */
  imageClassName?: string;
}

/**
 * A picture of the app in the page's color mode. On web a plain `img`, where
 * react-native-web's `Image` is a background: the browser keeps its room from
 * its size, and loads it when it comes close.
 */
export function AppScreenshot({
  screenshot,
  eager = false,
  className,
  imageClassName,
}: AppScreenshotProps): ReactNode {
  const mode = useCurrentMode();
  const path = screenshotPath(screenshot, mode);
  return (
    <View
      className={twMerge(
        "overflow-hidden rounded-md border border-border-muted bg-screen shadow-l",
        className,
      )}
    >
      {Platform.OS === "web" ? (
        <img
          src={path}
          alt={screenshot.alt}
          width={screenshot.width}
          height={screenshot.height}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          className={twMerge("block h-auto w-full", imageClassName)}
        />
      ) : (
        <Image
          accessible
          source={{ uri: serverUrl(path) }}
          accessibilityLabel={screenshot.alt}
          style={{
            width: "100%",
            aspectRatio: screenshot.width / screenshot.height,
          }}
        />
      )}
    </View>
  );
}
