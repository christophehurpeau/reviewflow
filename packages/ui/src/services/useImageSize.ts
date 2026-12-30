import { useEffect, useState } from "react";
import { Image } from "react-native";

export interface ImageSize {
  width: number;
  height: number;
}

/**
 * An image's own size, null until it is known, `"failed"` when it cannot be
 * loaded: an image has no size until then, and react-native-web renders it at
 * 0x0 without one. A null source is not loaded.
 */
export const useImageSize = (
  source: string | null,
): ImageSize | "failed" | null => {
  const [size, setSize] = useState<ImageSize | "failed" | null>(null);

  useEffect(() => {
    if (source === null) return undefined;
    let cancelled = false;
    Image.getSize(
      source,
      (width, height) => {
        if (!cancelled) setSize({ width, height });
      },
      () => {
        if (!cancelled) setSize("failed");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [source]);

  return size;
};
