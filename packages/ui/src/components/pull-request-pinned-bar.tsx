import type { PrStatus } from "@reviewflow/sdk";
import { Text, View } from "alouette";
import type { ComponentRef, ReactNode, RefObject } from "react";
import { createContext, use, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { emojify } from "../services/emojify.ts";
import { StatusBadge } from "./pull-request-status-line.tsx";
import { scrollParentOf } from "./scroll-parent.ts";

const pinnedTitleHeight = 48;

const PinnedHeightContext = createContext(0);

/**
 * How many pixels at the top of the scroll container the pull request's
 * pinned bar covers, for a sticky element below it to stick under it; 0 on
 * native, where nothing sticks, and outside the pull request screen.
 */
export const usePinnedHeight = (): number => use(PinnedHeightContext);

const useStuckAt = (bar: RefObject<unknown>, top: number): boolean => {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    let frame: number | null = null;
    const measure = (): void => {
      frame = null;
      const element = bar.current;
      if (!(element instanceof HTMLElement)) return;
      const container = scrollParentOf(element);
      const containerTop =
        container === null ? 0 : container.getBoundingClientRect().top;
      setStuck(element.getBoundingClientRect().top - containerTop <= top + 0.5);
    };
    const schedule = (): void => {
      frame ??= requestAnimationFrame(measure);
    };
    schedule();
    document.addEventListener("scroll", schedule, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    };
  }, [bar, top]);
  return stuck;
};

/**
 * How many pixels at the bottom of the scroll container a bar stuck there
 * covers, for a column sticky beside the diff to end above it.
 */
export const CoveredBottomContext = createContext(0);

export const useCoveredBottom = (): number => use(CoveredBottomContext);

interface PinnedTitleProps {
  start?: ReactNode;
  end?: ReactNode;
  status: PrStatus | null;
  number: number;
  title: string;
}

function PinnedTitle({
  start,
  end,
  status,
  number,
  title,
}: PinnedTitleProps): ReactNode {
  return (
    <View className="absolute inset-x-0 bottom-full h-[48px] justify-center bg-screen px-l">
      <View className="mx-auto w-full max-w-page flex-row items-center gap-sm">
        {start}
        {status === null ? null : <StatusBadge status={status} />}
        <Text
          numberOfLines={1}
          className="min-w-0 flex-1 font-heading-bold text-lg"
        >
          <Text className="font-heading text-muted">
            {`#${String(number)} `}
          </Text>
          {emojify(title)}
        </Text>
        {end}
      </View>
    </View>
  );
}

interface PullRequestPinnedBarProps extends PinnedTitleProps {
  /** the row that sticks: the tabs and the actions */
  children: ReactNode;
  /** what scrolls under the bar, told its height by `usePinnedHeight` */
  below: ReactNode;
}

/**
 * The tabs row sticks to the top of the scroll container on the web, the
 * full width of the screen so a widened split diff never shows beside it.
 * Once it sticks, the header above it has scrolled away, and a one-line title
 * takes its place over the bar: laid out of the flow, it moves nothing under
 * it.
 */
export function PullRequestPinnedBar({
  children,
  below,
  ...title
}: PullRequestPinnedBarProps): ReactNode {
  const bar = useRef<ComponentRef<typeof View>>(null);
  const [barHeight, setBarHeight] = useState(0);
  const stuck = useStuckAt(bar, pinnedTitleHeight);
  const pinnedHeight =
    Platform.OS === "web" ? pinnedTitleHeight + barHeight : 0;
  return (
    <>
      <View
        ref={bar}
        className="web:sticky web:z-20 web:mx-[calc(50%-50cqw)] web:w-[100cqw]"
        style={Platform.OS === "web" ? { top: pinnedTitleHeight } : undefined}
        onLayout={(event) => {
          setBarHeight(event.nativeEvent.layout.height);
        }}
      >
        <View className="-mx-l bg-screen px-l py-sm">
          {stuck ? <PinnedTitle {...title} /> : null}
          <View className="mx-auto w-full max-w-page">{children}</View>
        </View>
      </View>
      <PinnedHeightContext value={pinnedHeight}>{below}</PinnedHeightContext>
    </>
  );
}
