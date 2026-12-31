import type {
  DiffGroup,
  DiffImpactsResponse,
  DiffOmittedFile,
  DiffOmittedReason,
  DiffReadingOrderResponse,
} from "@reviewflow/sdk";
import { isAttachablePath, pluralOf, subjectsOf } from "@reviewflow/sdk";
import { DensityScope, Icon, PressableBox, Text, View } from "alouette";
import type {
  FileOutlineEntry,
  FileOutlineFile,
  FileTreeDecoration,
} from "alouette-file-tree";
import { FileOutline, FileTypeIcon } from "alouette-file-tree";
import { PackageDuotoneIcon } from "alouette-icons/phosphor-icons/Package";
import type { ReactNode } from "react";
import { Platform } from "react-native";
import { useDiffSettings } from "./branch-diff/use-diff-settings.tsx";
import { useDiffThemeStatusColors } from "./branch-diff/use-diff-theme-status-colors.ts";
import { leftOutLabel } from "./omission-label.ts";
import { PullRequestDiffImpactsSummary } from "./pull-request-diff-impacts-summary.tsx";
import type { ImpactsStatus } from "./pull-request-diff-impacts.ts";
import type { DiffTreeFileStatus } from "./pull-request-diff-tree-files.ts";
import { statusAccents } from "./pull-request-diff-tree-files.ts";

/** Past this many names over the range, the rows carry their counts only. */
export const maxOverviewNames = 50;

/** `none`: no checkout, or a source that cannot order. */
export type OverviewReadingOrderStatus =
  | "failed"
  | "none"
  | "reading"
  | "ready";

interface OverviewName {
  path: string;
  entry: boolean;
  /** in the patch, so the viewer renders it: false for an omitted file */
  shown: boolean;
  /** the file a test covers, listed above it; null for any other name */
  subject: string | null;
}

interface OverviewWorkspace {
  name: string;
  files: number;
  tests: number;
  names: OverviewName[];
}

/**
 * The workspace of a path the groups do not list (an omitted file): the
 * longest group directory holding it, else its first directory, as the diff
 * groups a repository without checkout.
 */
const workspaceOf = (path: string, names: readonly string[]): string => {
  const holding = names
    .filter((name) => name !== "" && path.startsWith(`${name}/`))
    .toSorted((left, right) => right.length - left.length)[0];
  if (holding !== undefined) return holding;
  if (names.includes("")) return "";
  const slash = path.indexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
};

interface SummarizeInput {
  groups: readonly DiffGroup[];
  omitted: readonly DiffOmittedFile[];
  readingOrder: DiffReadingOrderResponse | null;
  displayOrder: DiffReadingOrderResponse | null;
  /** every file rather than the roots */
  every: boolean;
}

/**
 * The paths as the viewer lays them out: by the reading order when it orders
 * the files, its tests below each file; by the groups otherwise. A path it
 * does not name comes after, as the viewer appends it.
 */
const displayedPaths = (
  groups: readonly DiffGroup[],
  displayOrder: DiffReadingOrderResponse | null,
): string[] => [
  ...new Set([
    ...(displayOrder?.groups ?? []).flatMap(({ files }) =>
      files.flatMap(({ path, attached }) => [path, ...attached]),
    ),
    ...groups.flatMap(({ paths }) => paths),
  ]),
];

interface WithTestsInput {
  paths: readonly string[];
  code: readonly string[];
  /** a test's subject as the reading order attached it */
  readSubjects: ReadonlyMap<string, string>;
  byPosition: (left: string, right: string) => number;
  nameOf: (path: string, subject: string | null) => OverviewName;
}

/**
 * Every file of a workspace, each followed by its tests, whatever the order
 * of the diff: the reading order's subject, else one named like it
 * (`subjectsOf`). A test covering no changed file comes last.
 */
const withTests = ({
  paths,
  code,
  readSubjects,
  byPosition,
  nameOf,
}: WithTestsInput): OverviewName[] => {
  const codeSet = new Set(code);
  const testsOf = new Map<string, string[]>();
  const uncovered: string[] = [];
  for (const test of paths.filter(isAttachablePath)) {
    const subject =
      readSubjects.get(test) ??
      subjectsOf(test).find((candidate) => codeSet.has(candidate));
    if (subject === undefined || !codeSet.has(subject)) uncovered.push(test);
    else testsOf.set(subject, [...(testsOf.get(subject) ?? []), test]);
  }
  return [
    ...code
      .toSorted(byPosition)
      .flatMap((path) => [
        nameOf(path, null),
        ...(testsOf.get(path) ?? [])
          .toSorted(byPosition)
          .map((test) => nameOf(test, path)),
      ]),
    ...uncovered.toSorted(byPosition).map((test) => nameOf(test, null)),
  ];
};

const summarize = ({
  groups,
  omitted,
  readingOrder,
  displayOrder,
  every,
}: SummarizeInput): OverviewWorkspace[] => {
  const groupNames = [
    ...new Set([
      ...(displayOrder?.groups ?? []).map(({ name }) => name),
      ...groups.map(({ name }) => name),
    ]),
  ];
  const pathsByWorkspace = new Map<string, string[]>(
    groupNames.map((name) => [name, []]),
  );
  for (const { name, paths } of groups) {
    pathsByWorkspace.get(name)!.push(...paths);
  }
  for (const { path } of omitted) {
    const name = workspaceOf(path, groupNames);
    pathsByWorkspace.set(name, [...(pathsByWorkspace.get(name) ?? []), path]);
  }
  const readingFiles = new Map(
    (readingOrder?.groups ?? []).map(({ name, files }) => [name, files]),
  );
  const position = new Map(
    displayedPaths(groups, displayOrder).map((path, index) => [path, index]),
  );
  const byPosition = (left: string, right: string): number =>
    (position.get(left) ?? Infinity) - (position.get(right) ?? Infinity) || 0;
  const entries = new Set(
    (readingOrder?.groups ?? []).flatMap(({ files }) =>
      files.filter(({ entry }) => entry).map(({ path }) => path),
    ),
  );
  const readSubjects = new Map(
    (readingOrder?.groups ?? []).flatMap(({ files }) =>
      files.flatMap(({ path, attached }) =>
        attached.map((test) => [test, path] as const),
      ),
    ),
  );
  const nameOf = (path: string, subject: string | null): OverviewName => ({
    path,
    entry: entries.has(path),
    shown: position.has(path),
    subject,
  });

  return [...pathsByWorkspace]
    .filter(([, paths]) => paths.length > 0)
    .map(([name, paths]) => {
      const code = paths.filter((path) => !isAttachablePath(path));
      const roots = (readingFiles.get(name) ?? []).filter(({ root }) => root);
      const names = ((): OverviewName[] => {
        if (every) {
          return withTests({ paths, code, readSubjects, byPosition, nameOf });
        }
        const listed = roots.length > 0 ? roots.map(({ path }) => path) : code;
        return listed.toSorted(byPosition).map((path) => nameOf(path, null));
      })();
      return {
        name,
        files: code.length,
        tests: paths.length - code.length,
        names,
      };
    });
};

const relativeTo = (workspace: string, path: string): string =>
  workspace !== "" && path.startsWith(`${workspace}/`)
    ? path.slice(workspace.length + 1)
    : path;

const splitLabel = (label: string): { name: string; directory: string } => {
  const slash = label.lastIndexOf("/");
  return {
    name: label.slice(slash + 1),
    directory: label.slice(0, Math.max(slash, 0)),
  };
};

const countsOf = (files: number, tests: number): string =>
  tests === 0
    ? pluralOf(files, "file")
    : `${pluralOf(files, "file")} · ${pluralOf(tests, "test")}`;

interface OverviewChipProps {
  path: string;
  label: string;
  entry: boolean;
  status: DiffTreeFileStatus | null;
  /** null: not in the diff below (an omitted file), nothing to go to */
  onPress: (() => void) | null;
}

/** Inline, on a narrow screen: the file's name first, its directory under it, so the names line up. */
function OverviewChip({
  path,
  label,
  entry,
  status,
  onPress,
}: OverviewChipProps): ReactNode {
  const { name, directory } = splitLabel(label);
  const test = isAttachablePath(path);
  const content = (
    <View className="flex-row items-start gap-xs">
      <View className="pt-[2px]">
        <FileTypeIcon path={path} size={16} />
      </View>
      <View className="min-w-0 shrink gap-[1px]">
        {/* one Text, so "entry" sits on the name's baseline */}
        <Text
          accent={status === null ? undefined : statusAccents[status]}
          className={((): string => {
            if (status !== null) {
              return test
                ? "text-sm text-accent"
                : "font-body-bold text-sm text-accent";
            }
            return test
              ? "text-sm text-muted"
              : "font-body-bold text-sm text-sharp";
          })()}
        >
          {name}
          {entry ? (
            <Text className="font-body text-xs text-muted"> · entry</Text>
          ) : null}
        </Text>
        {directory === "" ? null : (
          <Text className="text-xs text-muted">{directory}</Text>
        )}
      </View>
    </View>
  );
  if (onPress === null) {
    return <View className="rounded-sm px-xs py-xxs">{content}</View>;
  }
  return (
    <PressableBox
      variant="soft"
      accent="neutral"
      aria-label={`Go to ${path}`}
      className="rounded-sm px-xs py-xxs"
      onPress={onPress}
    >
      {content}
    </PressableBox>
  );
}

/** The files of a workspace as the outline takes them: a test within its subject. */
const outlineFilesOf = (names: readonly OverviewName[]): FileOutlineEntry[] => {
  const nestedOf = new Map<string, FileOutlineFile[]>();
  const entries: FileOutlineEntry[] = [];
  for (const { path, shown, subject } of names) {
    const file = { path, disabled: !shown };
    if (subject === null) {
      const nested: FileOutlineFile[] = [];
      nestedOf.set(path, nested);
      entries.push({ ...file, nested });
    } else {
      // always listed after its subject (`withTests`)
      nestedOf.get(subject)?.push(file);
    }
  }
  return entries;
};

const outlineDecorationOf = (
  { path, entry, shown }: OverviewName,
  viewedPaths: ReadonlySet<string>,
  omissions: ReadonlyMap<string, DiffOmittedReason>,
): FileTreeDecoration | null => {
  const entryNotes = entry ? ["entry"] : [];
  if (!shown) {
    const reason = omissions.get(path);
    return {
      parts: [{ text: [...entryNotes, "left out"].join(" · ") }],
      label:
        reason === undefined
          ? undefined
          : [...entryNotes, leftOutLabel(reason)].join(", "),
    };
  }
  const notes = [...entryNotes, ...(viewedPaths.has(path) ? ["viewed"] : [])];
  return notes.length === 0 ? null : { parts: [{ text: notes.join(" · ") }] };
};

interface OverviewOutlineProps {
  workspaces: readonly OverviewWorkspace[];
  omitted: readonly DiffOmittedFile[];
  statuses: ReadonlyMap<string, DiffTreeFileStatus>;
  viewedPaths: readonly string[];
  currentPath: string | null;
  onFilePress: (path: string) => void;
}

/**
 * Beside the diff: every file, under its workspace, which folds, its tests a
 * level below it. The file the diff is scrolled to is selected, and kept in
 * view in the column. The statuses take the git colors of the diff's theme.
 */
function OverviewOutline({
  workspaces,
  omitted,
  statuses,
  viewedPaths,
  currentPath,
  onFilePress,
}: OverviewOutlineProps): ReactNode {
  const { theme } = useDiffSettings();
  const statusColors = useDiffThemeStatusColors(theme);
  const viewed = new Set(viewedPaths);
  const omissions = new Map(omitted.map(({ path, reason }) => [path, reason]));
  const names = workspaces.flatMap((workspace) => workspace.names);
  return (
    <DensityScope density={Platform.OS === "web" ? "compact" : "comfortable"}>
      <FileOutline
        aria-label="Files in reading order"
        groups={workspaces.map(({ name, files, tests, names: listed }) => ({
          id: name,
          title: name === "" ? "Root" : name,
          icon: <PackageDuotoneIcon />,
          description: countsOf(files, tests),
          folder: name,
          files: outlineFilesOf(listed),
        }))}
        statuses={Object.fromEntries(
          names.flatMap(({ path, shown }) => {
            const status = shown ? statuses.get(path) : undefined;
            return status === undefined ? [] : [[path, status]];
          }),
        )}
        decorations={Object.fromEntries(
          names.flatMap((name) => {
            const decoration = outlineDecorationOf(name, viewed, omissions);
            return decoration === null ? [] : [[name.path, decoration]];
          }),
        )}
        statusColors={statusColors}
        groupRowClassName="bg-screen web:sticky web:top-0 web:z-1"
        selectedPath={currentPath}
        onSelect={onFilePress}
      />
    </DensityScope>
  );
}

const statusNotes: Record<OverviewReadingOrderStatus, string | null> = {
  ready: null,
  none: null,
  reading: "Reading the entry points: files are listed meanwhile.",
  failed: "The entry points could not be read: files are listed instead.",
};

const noStatuses: ReadonlyMap<string, DiffTreeFileStatus> = new Map();
const noPaths: readonly string[] = [];

export interface PullRequestDiffOverviewProps {
  /** `PullRequestDiffResponse.groups` of the range shown */
  groups: DiffGroup[];
  /** `PullRequestDiffResponse.omitted`: counted in their workspace */
  omitted: DiffOmittedFile[];
  /** where the roots and entry points come from; null until it is read */
  readingOrder: DiffReadingOrderResponse | null;
  readingOrderStatus: OverviewReadingOrderStatus;
  /** what the touched exports are used by outside the diff; null until it is read */
  impacts?: DiffImpactsResponse | null;
  impactsStatus?: ImpactsStatus;
  /** the reading order when the viewer orders the files by it, null in package order */
  displayOrder: DiffReadingOrderResponse | null;
  /** each file's git status (`fileStatusesOf`); a file it lacks is not colored */
  statuses?: ReadonlyMap<string, DiffTreeFileStatus>;
  /** marked viewed: said on their row aside the diff */
  viewedPaths?: readonly string[];
  /** the file the diff is scrolled to, lit aside the diff */
  currentPath?: string | null;
  /** brings the file into view in the diff below */
  onFilePress: (path: string) => void;
  /**
   * In a column beside the diff, which scrolls on its own: every file as a
   * tree row, its tests a level below it, with no cap on their number.
   */
  aside: boolean;
}

/**
 * What the range touches, by workspace: how many files (tests apart), then
 * the names to start reading from, its roots, else its files (every file
 * aside the diff), in the order the diff below shows them, each a link to its
 * file. Static content on the screen ground, with no surface of its own.
 */
export function PullRequestDiffOverview({
  groups,
  omitted,
  readingOrder,
  readingOrderStatus,
  impacts = null,
  impactsStatus = "none",
  displayOrder,
  statuses = noStatuses,
  viewedPaths = noPaths,
  currentPath = null,
  onFilePress,
  aside,
}: PullRequestDiffOverviewProps): ReactNode {
  const workspaces = summarize({
    groups,
    omitted,
    readingOrder,
    displayOrder,
    every: aside,
  });
  if (workspaces.length === 0) return null;
  const totalNames = workspaces.reduce(
    (total, { names }) => total + names.length,
    0,
  );
  const showNames = aside || totalNames <= maxOverviewNames;
  const note = statusNotes[readingOrderStatus];

  return (
    <View
      className={aside ? "gap-m py-xs" : "gap-l py-xs"}
      role="region"
      aria-label="Changes overview"
    >
      <View>
        <View className="flex-row items-baseline gap-xs">
          <Text className="font-heading-bold text-lg text-sharp">Changes</Text>
          <Text className="text-sm text-muted">
            {`in ${pluralOf(workspaces.length, "workspace")}`}
          </Text>
        </View>
        {aside ? (
          <OverviewOutline
            workspaces={workspaces}
            omitted={omitted}
            statuses={statuses}
            viewedPaths={viewedPaths}
            currentPath={currentPath}
            onFilePress={onFilePress}
          />
        ) : (
          workspaces.map(({ name, files, tests, names }) => (
            <View key={name} className="gap-sm">
              <View className="gap-xxs">
                <View className="flex-row items-center gap-xs">
                  <Icon
                    icon={<PackageDuotoneIcon />}
                    size={20}
                    className="text-accent"
                  />
                  <Text className="shrink font-heading-bold text-base text-sharp">
                    {name === "" ? "Root" : name}
                  </Text>
                </View>
                <Text className="pl-[28px] text-xs text-muted">
                  {countsOf(files, tests)}
                </Text>
              </View>
              {showNames && names.length > 0 ? (
                <View className="flex-row flex-wrap gap-xs">
                  {names.map(({ path, entry, shown }) => (
                    <OverviewChip
                      key={path}
                      path={path}
                      label={relativeTo(name, path)}
                      entry={entry}
                      status={shown ? (statuses.get(path) ?? null) : null}
                      onPress={
                        shown
                          ? () => {
                              onFilePress(path);
                            }
                          : null
                      }
                    />
                  ))}
                </View>
              ) : null}
            </View>
          ))
        )}
      </View>
      {showNames ? null : (
        <Text className="text-xs text-muted">
          {`Names are left out past ${String(maxOverviewNames)}.`}
        </Text>
      )}
      {note === null ? null : (
        <Text className="text-xs text-muted">{note}</Text>
      )}
      <PullRequestDiffImpactsSummary
        impacts={impacts}
        status={impactsStatus}
        changedPaths={[
          ...groups.flatMap(({ paths }) => paths),
          ...omitted.map(({ path }) => path),
        ]}
      />
    </View>
  );
}
