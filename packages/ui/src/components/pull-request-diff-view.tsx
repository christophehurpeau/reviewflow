import type {
  DiffReadingOrderResponse,
  DiffStep,
  DiffWhitespace,
  PullRequestDiffResponse,
} from "@reviewflow/sdk";
import { readingStepsOf } from "@reviewflow/sdk";
import {
  AccentScope,
  Code,
  IndeterminateCircularProgress,
  IndeterminateLinearProgress,
  InfoMessage,
  Tab,
  Tabs,
  Text,
  TooltipIconButton,
  View,
  WarningMessage,
  useCurrentBreakpointNameFiltered,
  useCurrentMode,
} from "alouette";
import { ArrowsInLineVerticalRegularIcon } from "alouette-icons/phosphor-icons/ArrowsInLineVertical";
import { ArrowsOutLineVerticalRegularIcon } from "alouette-icons/phosphor-icons/ArrowsOutLineVertical";
import { ColumnsRegularIcon } from "alouette-icons/phosphor-icons/Columns";
import { FootprintsRegularIcon } from "alouette-icons/phosphor-icons/Footprints";
import { RowsRegularIcon } from "alouette-icons/phosphor-icons/Rows";
import { TreeStructureRegularIcon } from "alouette-icons/phosphor-icons/TreeStructure";
import type { ComponentRef, ReactNode } from "react";
import {
  Suspense,
  lazy,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import type { PullRequestDiffRefusal } from "../dataSource.ts";
import { usePullRequestDataSource } from "../dataSource.ts";
import { usePullRequestReviewDraft } from "../services/PullRequestReviewDraftProvider.tsx";
import { usePullRequestSlots } from "../slots.tsx";
import {
  useDiffSettings,
  useWhitespaceToggle,
} from "./branch-diff/use-diff-settings.tsx";
import { WhitespaceButton } from "./branch-diff/whitespace-button.tsx";
import { OmittedFiles } from "./omitted-files.tsx";
import type { PullRequestCollapse } from "./pull-request-diff-collapse.ts";
import { usePullRequestCollapse } from "./pull-request-diff-collapse.ts";
import type { PullRequestDiffTarget } from "./pull-request-diff-data.ts";
import {
  useMissingCheckoutReason,
  usePullRequestDiff,
  usePullRequestImpacts,
  usePullRequestReadingOrder,
} from "./pull-request-diff-data.ts";
import type { ImpactsStatus } from "./pull-request-diff-impacts.ts";
import {
  DiffFileElementsContext,
  createDiffFileElements,
  useFileInView,
} from "./pull-request-diff-jump.ts";
import type { Composer } from "./pull-request-diff-lines.ts";
import type { OverviewReadingOrderStatus } from "./pull-request-diff-overview.tsx";
import { PullRequestDiffOverview } from "./pull-request-diff-overview.tsx";
import { diffTreeFilesOf } from "./pull-request-diff-tree-files.ts";
import { PullRequestDiffTree } from "./pull-request-diff-tree.tsx";
import type {
  DiffStyle,
  PullRequestDiffReview,
} from "./pull-request-diff-viewer.tsx";
import {
  useCoveredBottom,
  usePinnedHeight,
} from "./pull-request-pinned-bar.tsx";
import { PullRequestReadingSteps } from "./pull-request-reading-steps.tsx";
import type { ViewedPartMarks } from "./pull-request-viewed-parts.ts";
import {
  noViewedPartMarks,
  withoutPartMarks,
} from "./pull-request-viewed-parts.ts";
import type { WalkthroughDisplay } from "./pull-request-walkthrough.tsx";
import {
  PullRequestWalkthroughDiff,
  groupsOfPatch,
} from "./pull-request-walkthrough.tsx";
import { cssVariableOf, scrollToTopOf } from "./scroll-parent.ts";
import { useScrollportHeight } from "./use-scrollport-height.ts";

const PullRequestDiffViewer = lazy(
  () => import("./pull-request-diff-viewer.tsx"),
);

/** only the web has a tree: elsewhere it is a flat list, of no use beside the diff */
const diffTreeAvailable = Platform.OS === "web";

/** what the sticky columns leave free under them, at the bottom of what scrolls */
const asideBottomMargin = 16;
/** the Reading order / Tree tabs above the tree, which takes the rest of the list's height */
const asideTabsHeight = 64;

type AsideView = "list" | "tree";

interface DiffSourceProps {
  diff: PullRequestDiffResponse;
  asked: DiffWhitespace;
}

/**
 * Said only when git could have answered and did not, or when GitHub could not
 * hide whitespace as asked: a silent fallback hides a broken fetch, and a
 * reindented file read as hidden would be read as rewritten.
 */
function DiffSource({ diff, asked }: DiffSourceProps): ReactNode {
  const fallback =
    diff.source === "git" || diff.fallbackReason === null
      ? null
      : `Read from GitHub: local git could not (${diff.fallbackReason}).`;
  const whitespace =
    asked === "hide" && diff.whitespace === "show"
      ? "Whitespace changes are shown: GitHub's API cannot hide them."
      : null;
  if (fallback === null && whitespace === null) return null;
  return (
    <InfoMessage>
      {[fallback, whitespace].filter((line) => line !== null).join(" ")}
    </InfoMessage>
  );
}

const stepLabels: Record<DiffStep, string> = {
  fetching: "fetching commits…",
  diffing: "computing diff…",
};

/** What a read in progress is waiting on, when the source says: a large fetch takes tens of seconds. */
function DiffLoading({ step }: { step?: DiffStep | null }): ReactNode {
  return (
    <View className="items-center gap-xs py-xl">
      <IndeterminateCircularProgress loading expectedDurationMs={1000} />
      {step === null || step === undefined ? null : (
        <Text className="text-sm text-muted">{stepLabels[step]}</Text>
      )}
    </View>
  );
}

/**
 * The source reads a diff from a local checkout only, and has none for this
 * repository: says which file to edit and the line to add, rather than
 * failing without a reason.
 */
export function DiffRefused({
  refused,
  action,
}: {
  refused: PullRequestDiffRefusal;
  /** overrides the `renderRepositoryAction` slot: a button to where the checkout is configured */
  action?: ReactNode;
}): ReactNode {
  const { reason, ownerRepo, configPath, detail } = refused;
  const { renderRepositoryAction } = usePullRequestSlots();
  const shownAction = action ?? renderRepositoryAction?.(ownerRepo, reason);
  return (
    <WarningMessage>
      <View className="gap-xs">
        <Text className="font-body-bold text-sm">
          {reason === "notConfigured"
            ? `${ownerRepo} has no local checkout configured, so its diff is not read.`
            : `The configured checkout of ${ownerRepo} cannot be used.`}
        </Text>
        <Text className="text-sm">{detail}</Text>
        <Text className="text-sm">
          {"Add the line below to "}
          <Code className="text-sm">{configPath}</Code>, under "repos":
        </Text>
        <Code className="text-sm">{`"${ownerRepo}": "/path/to/checkout"`}</Code>
        {shownAction === null || shownAction === undefined ? null : (
          <View className="flex-row">{shownAction}</View>
        )}
      </View>
    </WarningMessage>
  );
}

interface PullRequestDiffViewProps {
  range: PullRequestDiffTarget;
  /** left of the toolbar: a scope switch, a counter */
  toolbarStart?: ReactNode;
  /** last in the toolbar: the action the diff is read for */
  toolbarEnd?: ReactNode;
  /** beside the file order: another way to read the files, an icon button */
  orderEnd?: ReactNode;
  /** a line of the toolbar under its buttons, sticking with them; absent: none */
  toolbarRow?: ReactNode;
  /** a column right of the diff, once it is wide enough for one: the `renderReviewAside` slot */
  renderEndAside?: () => ReactNode;
  /** absent: read-only, no threads, no commenting */
  review?: PullRequestDiffReview;
  /** set: the diff is read step by step, in place of its files' order */
  walkthrough?: WalkthroughDisplay | null;
}

/**
 * One range of the pull request's diff with the toolbar every diff here has:
 * split/unified, whitespace shown or hidden, open and close every file. Local
 * git when the repository is here, GitHub's API otherwise
 * (`PullRequestDiffResponse`).
 *
 * The toolbar sticks to the top of the scroll container, so what it carries
 * stays in reach down a long diff; the file headers, sticky too, are pinned
 * under it at its measured height rather than behind it. The loading bar is in
 * it, laid over its bottom edge so its height never moves the headers.
 *
 * The viewer renders a deferred diff and is memoized: a toolbar press commits
 * at once, and rendering every file of the next patch is interruptible work
 * that happens after it, rather than a freeze before the press shows.
 *
 * Hiding whitespace is refused while a comment is being written: its line may
 * leave the patch, and the comment with it.
 *
 * The review is the range's: its commit anchorings, its right-only side. A
 * diff read for another range (the commit stepped from, the scope switched
 * from) is never rendered under it, which would badge, mark and anchor its
 * files as this range's: the loader stands in until this range's diff is
 * read. A whitespace toggle keeps the range, so its previous diff stays.
 */
export function PullRequestDiffView({
  range,
  toolbarStart,
  toolbarEnd,
  orderEnd,
  toolbarRow,
  renderEndAside,
  review,
  walkthrough = null,
}: PullRequestDiffViewProps): ReactNode {
  const [diffStyle, setDiffStyle] = useState<DiffStyle>("split");
  const [toolbarHeight, setToolbarHeight] = useState(0);
  const pinnedHeight = usePinnedHeight();
  const stickyTop = pinnedHeight + toolbarHeight;
  const coveredBottom = useCoveredBottom();
  const fileElements = useMemo(createDiffFileElements, []);
  const highlightProbe = useRef<ComponentRef<typeof View>>(null);
  const toolbar = useRef<ComponentRef<typeof View>>(null);
  const asideMaxHeight =
    useScrollportHeight(toolbar) -
    stickyTop -
    asideBottomMargin -
    coveredBottom;
  // a JS breakpoint rather than `xl:` classes: the sticky offset is the measured toolbar's
  const aside = useCurrentBreakpointNameFiltered(["base", "wide"]) === "wide";
  const whitespace = useWhitespaceToggle();
  const { diff, cached, error, loading, step, refused } = usePullRequestDiff(
    range,
    whitespace.whitespace,
  );
  const rangeKey = `${range.base}..${range.head}`;
  // a cached diff is a previous request's: only an answer tells which range it is
  const [answered, setAnswered] = useState<{
    diff: PullRequestDiffResponse;
    rangeKey: string;
  } | null>(null);
  if (diff !== null && !cached && answered?.diff !== diff) {
    setAnswered({ diff, rangeKey });
  }
  const deferred = useDeferredValue(answered);
  const shownDiff = deferred?.rangeKey === rangeKey ? deferred.diff : null;
  const collapse = usePullRequestCollapse();
  // of one walkthrough: a new one splits the files another way
  const walkthroughKey =
    walkthrough === null
      ? null
      : `${walkthrough.walkthrough.head}:${walkthrough.walkthrough.writtenAt}`;
  const [partMarks, setPartMarks] = useState<{
    walkthroughKey: string | null;
    marks: ViewedPartMarks;
  }>({ walkthroughKey: null, marks: noViewedPartMarks });
  const wholeFilesReview = useMemo(
    () =>
      review === undefined
        ? undefined
        : {
            ...review,
            // the whole file's mark replaces those of its parts
            onViewed: (path: string, viewed: boolean): Promise<void> => {
              setPartMarks((previous) => ({
                ...previous,
                marks: withoutPartMarks(previous.marks, path),
              }));
              return review.onViewed(path, viewed);
            },
          },
    [review],
  );
  const draft = usePullRequestReviewDraft();
  // a commit's composer; the pull request's lives with the draft, which pins the range
  const [commitComposer, setCommitComposer] = useState<{
    commit: string;
    composer: Composer;
  } | null>(null);
  const shownCommit = review?.commitOid ?? review?.commitFiles?.oid ?? null;
  // kept per commit: stepping to the next commit does not carry it onto its lines
  const shownCommitComposer =
    commitComposer?.commit === shownCommit ? commitComposer.composer : null;
  const onCommitComposerChange = useMemo(
    () =>
      (composer: Composer | null): void => {
        setCommitComposer(
          composer === null || shownCommit === null
            ? null
            : { commit: shownCommit, composer },
        );
      },
    [shownCommit],
  );
  const composing =
    review !== undefined &&
    (shownCommitComposer !== null ||
      (review.commitOid === undefined && draft.composer !== null));
  const mode = useCurrentMode();
  const { wordWrap, theme, fontFamily, fileOrder, setFileOrder } =
    useDiffSettings();
  const { readsFromGitHubOnly } = usePullRequestDataSource();
  const missingCheckout = useMissingCheckoutReason(range);
  const readingOrder = usePullRequestReadingOrder(
    range,
    missingCheckout === null,
  );
  const ordered =
    readingOrder.available &&
    missingCheckout === null &&
    fileOrder === "reading";
  const [stepByStep, setStepByStep] = useState(false);
  const readingStepCount = useMemo(
    () =>
      readingOrder.value === null
        ? 0
        : readingStepsOf(readingOrder.value).length,
    [readingOrder.value],
  );
  const readingSteps: DiffReadingOrderResponse | null =
    ordered && walkthrough === null && stepByStep && readingStepCount > 1
      ? readingOrder.value
      : null;
  const impacts = usePullRequestImpacts(range, missingCheckout === null);
  const impactsStatus = ((): ImpactsStatus => {
    if (impacts.value !== null) return "ready";
    if (impacts.reading) return "reading";
    if (impacts.error !== null) return "failed";
    return "none";
  })();
  const overviewStatus = ((): OverviewReadingOrderStatus => {
    if (readingOrder.value !== null) return "ready";
    if (readingOrder.reading) return "reading";
    if (readingOrder.error !== null) return "failed";
    return "none";
  })();
  const [requestedAsideView, setRequestedAsideView] =
    useState<AsideView | null>(null);
  const asideView = ((): AsideView => {
    if (!diffTreeAvailable) return "list";
    if (requestedAsideView !== null) return requestedAsideView;
    return ordered ? "list" : "tree";
  })();
  const listTab = (
    <Tab
      value="list"
      label={readingOrder.available ? "Reading order" : "Workspaces"}
    />
  );
  const treeFiles = useMemo(
    () => (shownDiff === null ? [] : diffTreeFilesOf(shownDiff)),
    [shownDiff],
  );
  const statuses = useMemo(
    () =>
      new Map(
        treeFiles.flatMap(({ path, status }) =>
          status === null ? [] : [[path, status] as const],
        ),
      ),
    [treeFiles],
  );
  const reviewedFiles = review?.files;
  const viewedPaths = useMemo(
    () =>
      (reviewedFiles ?? [])
        .filter(({ viewed }) => viewed === "viewed")
        .map(({ path }) => path),
    [reviewedFiles],
  );
  const fileInView = useFileInView(
    fileElements,
    toolbar,
    aside && asideView === "list",
  );

  const goToFile = (path: string): void => {
    const element = fileElements.elementOf(path);
    if (element === undefined) return;
    scrollToTopOf(element, stickyTop);
    const color = cssVariableOf(highlightProbe.current, "--color-enabled");
    if (color !== "") fileElements.highlight(path, color);
  };

  const endAside = aside ? (renderEndAside?.() ?? null) : null;

  return (
    <View
      className={
        aside && diffStyle === "split"
          ? "gap-m web:relative web:left-1/2 web:w-[100cqw] web:-translate-x-1/2"
          : "gap-m"
      }
    >
      <View
        ref={toolbar}
        className="-mx-l flex-row flex-wrap items-center justify-between gap-xs bg-screen px-l py-sm web:sticky web:z-10"
        style={{ top: pinnedHeight }}
        onLayout={(event) => {
          setToolbarHeight(event.nativeEvent.layout.height);
        }}
      >
        {/* sized to the bar: a zero-height box under the sticky toolbar left
            Chromium painting the faded bar on, at its last width */}
        <View className="absolute inset-x-l bottom-0 h-0.5">
          <IndeterminateLinearProgress
            loading={
              loading ||
              (ordered && readingOrder.reading) ||
              deferred !== answered
            }
            size="xs"
          />
        </View>
        <View className="flex-row flex-wrap items-center gap-sm">
          {toolbarStart}
        </View>
        <View className="flex-row items-center gap-xs">
          <TooltipIconButton
            icon={
              diffStyle === "split" ? (
                <RowsRegularIcon />
              ) : (
                <ColumnsRegularIcon />
              )
            }
            size="sm"
            aria-label={
              diffStyle === "split" ? "Show unified diff" : "Show split diff"
            }
            onPress={() => {
              setDiffStyle(diffStyle === "split" ? "unified" : "split");
            }}
          />
          {readingOrder.available ? (
            <TooltipIconButton
              icon={<TreeStructureRegularIcon />}
              size="sm"
              accent={ordered ? "brand" : "neutral"}
              disabledReason={missingCheckout}
              aria-label={
                ordered
                  ? "Order files by package"
                  : "Order files for reading (experimental)"
              }
              onPress={() => {
                setFileOrder(ordered ? "packages" : "reading");
                setRequestedAsideView(null);
              }}
            />
          ) : null}
          {readingOrder.available ? (
            <TooltipIconButton
              icon={<FootprintsRegularIcon />}
              size="sm"
              accent={readingSteps === null ? "neutral" : "brand"}
              disabledReason={((): string | null => {
                if (missingCheckout !== null) return missingCheckout;
                if (walkthrough !== null) {
                  return "Switch to Files to read the reading order step by step";
                }
                if (!ordered) return "Order the files for reading first";
                if (readingOrder.value !== null && readingStepCount < 2) {
                  return "The reading order makes a single step";
                }
                return null;
              })()}
              aria-label={
                readingSteps === null
                  ? "Read step by step"
                  : "Read every file at once"
              }
              onPress={() => {
                setStepByStep(readingSteps === null);
              }}
            />
          ) : null}
          {orderEnd}
          <WhitespaceButton
            whitespace={whitespace.whitespace}
            disabledReason={((): string | null => {
              if (readsFromGitHubOnly) {
                return "GitHub's API cannot hide whitespace changes";
              }
              return composing
                ? "Post or close the comment being written first"
                : null;
            })()}
            onToggle={whitespace.toggle}
          />
          <TooltipIconButton
            icon={<ArrowsOutLineVerticalRegularIcon />}
            size="sm"
            aria-label="Open every file"
            onPress={collapse.expandAll}
          />
          <TooltipIconButton
            icon={<ArrowsInLineVerticalRegularIcon />}
            size="sm"
            aria-label="Close every file"
            onPress={collapse.collapseAll}
          />
          {toolbarEnd}
        </View>
        {toolbarRow === undefined || toolbarRow === null ? null : (
          <View className="w-full flex-row flex-wrap items-center gap-sm">
            {toolbarRow}
          </View>
        )}
      </View>
      {/* a row even without the column: opening it must not remount the diff */}
      <View className="flex-row items-start gap-xl">
        <View className="min-w-0 flex-1 gap-m">
          {error === null ? null : <WarningMessage>{error}</WarningMessage>}
          {ordered && readingOrder.error !== null ? (
            <WarningMessage>
              {`Files are in package order: the reading order failed (${readingOrder.error})`}
            </WarningMessage>
          ) : null}
          {refused === null ? null : <DiffRefused refused={refused} />}
          {(() => {
            if (shownDiff === null) {
              if (refused !== null || error !== null) return null;
              return <DiffLoading step={step} />;
            }
            const renderPart = (
              patch: string,
              partStickyTop: number,
              partReadingOrder: DiffReadingOrderResponse | null,
              partReview: PullRequestDiffReview | undefined,
              partCollapse: PullRequestCollapse,
            ): ReactNode => (
              <Suspense fallback={<DiffLoading />}>
                <DiffFileElementsContext value={fileElements}>
                  <PullRequestDiffViewer
                    pullRequest={range}
                    patch={patch}
                    groups={groupsOfPatch(shownDiff.groups, patch)}
                    readingOrder={partReadingOrder}
                    impacts={impacts.value}
                    sides={shownDiff.sides}
                    whitespace={shownDiff.whitespace}
                    diffStyle={diffStyle}
                    theme={theme}
                    themeType={mode}
                    fontFamily={fontFamily}
                    wordWrap={wordWrap}
                    stickyTop={partStickyTop}
                    collapse={partCollapse}
                    review={partReview}
                    commitComposer={shownCommitComposer}
                    onCommitComposerChange={onCommitComposerChange}
                  />
                </DiffFileElementsContext>
              </Suspense>
            );
            const stepped = ((): ReactNode => {
              if (walkthrough !== null) {
                return (
                  <PullRequestWalkthroughDiff
                    display={walkthrough}
                    review={review}
                    collapse={collapse}
                    viewedPaths={viewedPaths}
                    partMarks={
                      partMarks.walkthroughKey === walkthroughKey
                        ? partMarks.marks
                        : noViewedPartMarks
                    }
                    patch={shownDiff.patch}
                    aside={aside}
                    stickyTop={stickyTop}
                    renderDiff={(
                      patch,
                      partStickyTop,
                      partReview,
                      partCollapse,
                    ) =>
                      renderPart(
                        patch,
                        partStickyTop,
                        null,
                        partReview,
                        partCollapse,
                      )
                    }
                    onPartMarksChange={(marks) => {
                      setPartMarks({ walkthroughKey, marks });
                    }}
                  />
                );
              }
              if (readingSteps !== null) {
                return (
                  <PullRequestReadingSteps
                    key={rangeKey}
                    readingOrder={readingSteps}
                    impacts={impacts.value}
                    viewedPaths={viewedPaths}
                    patch={shownDiff.patch}
                    aside={aside}
                    stickyTop={stickyTop}
                    renderDiff={(patch, partReadingOrder, partStickyTop) =>
                      renderPart(
                        patch,
                        partStickyTop,
                        partReadingOrder,
                        wholeFilesReview,
                        collapse,
                      )
                    }
                  />
                );
              }
              return null;
            })();
            return (
              <View className="gap-m">
                <DiffSource diff={shownDiff} asked={whitespace.whitespace} />
                {stepped === null ? (
                  <View
                    className={aside ? "flex-row items-start gap-xl" : "gap-l"}
                  >
                    <View
                      className={
                        aside
                          ? "w-[280px] shrink-0 gap-sm web:sticky web:overflow-y-auto"
                          : ""
                      }
                      style={
                        aside
                          ? {
                              top: stickyTop,
                              maxHeight:
                                Platform.OS === "web"
                                  ? asideMaxHeight
                                  : undefined,
                            }
                          : undefined
                      }
                    >
                      {aside && diffTreeAvailable ? (
                        <Tabs
                          aria-label="Files listed"
                          value={asideView}
                          onValueChange={(value) => {
                            setRequestedAsideView(value as AsideView);
                          }}
                        >
                          {ordered ? listTab : null}
                          <Tab value="tree" label="Tree" />
                          {ordered ? null : listTab}
                        </Tabs>
                      ) : null}
                      {aside && asideView === "tree" ? (
                        // a height of its own: the tree virtualizes, and grows to every row without one
                        <View
                          style={
                            Platform.OS === "web"
                              ? { height: asideMaxHeight - asideTabsHeight }
                              : undefined
                          }
                        >
                          <PullRequestDiffTree
                            files={treeFiles}
                            viewedPaths={viewedPaths}
                            theme={theme}
                            onFilePress={goToFile}
                          />
                        </View>
                      ) : (
                        <PullRequestDiffOverview
                          groups={shownDiff.groups}
                          omitted={shownDiff.omitted}
                          readingOrder={readingOrder.value}
                          readingOrderStatus={overviewStatus}
                          impacts={impacts.value}
                          impactsStatus={impactsStatus}
                          displayOrder={
                            (aside && diffTreeAvailable) || ordered
                              ? readingOrder.value
                              : null
                          }
                          statuses={statuses}
                          viewedPaths={viewedPaths}
                          currentPath={fileInView}
                          aside={aside}
                          onFilePress={goToFile}
                        />
                      )}
                      {/* the file header is pierre's shadow DOM, which no accent
                    class reaches: the color is read here and handed to it */}
                      <AccentScope accent="info">
                        <View ref={highlightProbe} className="hidden" />
                      </AccentScope>
                    </View>
                    <View className="min-w-0 flex-1 gap-m">
                      <OmittedFiles omitted={shownDiff.omitted} />
                      {shownDiff.patch === "" ? (
                        <Text className="text-muted">no changes</Text>
                      ) : (
                        <Suspense fallback={<DiffLoading />}>
                          <DiffFileElementsContext value={fileElements}>
                            <PullRequestDiffViewer
                              pullRequest={range}
                              patch={shownDiff.patch}
                              groups={shownDiff.groups}
                              readingOrder={ordered ? readingOrder.value : null}
                              impacts={impacts.value}
                              sides={shownDiff.sides}
                              whitespace={shownDiff.whitespace}
                              diffStyle={diffStyle}
                              theme={theme}
                              themeType={mode}
                              fontFamily={fontFamily}
                              wordWrap={wordWrap}
                              stickyTop={stickyTop}
                              collapse={collapse}
                              review={wholeFilesReview}
                              commitComposer={shownCommitComposer}
                              onCommitComposerChange={onCommitComposerChange}
                            />
                          </DiffFileElementsContext>
                        </Suspense>
                      )}
                    </View>
                  </View>
                ) : (
                  <>
                    {/* the file header is pierre's shadow DOM: see the probe of the side column */}
                    <AccentScope accent="info">
                      <View ref={highlightProbe} className="hidden" />
                    </AccentScope>
                    {stepped}
                  </>
                )}
              </View>
            );
          })()}
        </View>
        {endAside === null || endAside === false ? null : (
          <View
            className="shrink-0 web:sticky"
            style={
              Platform.OS === "web"
                ? { top: stickyTop, height: asideMaxHeight }
                : undefined
            }
          >
            {endAside}
          </View>
        )}
      </View>
    </View>
  );
}
