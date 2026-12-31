import type { RefObject } from "react";
import { useLayoutEffect, useState } from "react";
import { useWindowDimensions } from "react-native";
import { scrollParentOf } from "./scroll-parent.ts";

/**
 * The height seen of what scrolls around `ref`: less than the window's when the
 * screen is in a dialog. The window's where nothing scrolls, and on native.
 */
export const useScrollportHeight = (ref: RefObject<unknown>): number => {
  const { height: windowHeight } = useWindowDimensions();
  const [containerHeight, setContainerHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (typeof HTMLElement === "undefined") return undefined;
    if (!(element instanceof HTMLElement)) return undefined;
    const container = scrollParentOf(element);
    if (container === null) return undefined;
    const measure = (): void => {
      setContainerHeight(container.clientHeight);
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(container);
    return () => {
      resize.disconnect();
    };
  }, [ref]);

  // never past the window: a container as tall as its content would grow with
  // what is sized from it, without end
  return Math.min(containerHeight ?? windowHeight, windowHeight);
};
