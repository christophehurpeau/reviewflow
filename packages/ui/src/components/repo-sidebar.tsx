import type {
  BranchPullRequest,
  CheckoutBranch,
  CheckoutBranchesResponse,
  CheckoutStatus,
  CheckoutWorktree,
  CheckoutWorktreeStatus,
  OpenPullRequest,
  OpenPullRequestsResponse,
  SettledBranchPullRequest,
} from "@reviewflow/sdk";
import { formatRelativeDate, pluralOf } from "@reviewflow/sdk";
import type { HeldEntry, SVGIconElement } from "alouette";
import {
  Badge,
  Button,
  DensityScope,
  HeldListItem,
  IndeterminateCircularProgress,
  InputSearch,
  ListHoldScope,
  PressableBox,
  SectionTitle,
  Text,
  TooltipIconButton,
  View,
  WarningMessage,
  useHeldList,
} from "alouette";
import { ArrowsClockwiseRegularIcon } from "alouette-icons/phosphor-icons/ArrowsClockwise";
import { BroomRegularIcon } from "alouette-icons/phosphor-icons/Broom";
import { FolderSimpleRegularIcon } from "alouette-icons/phosphor-icons/FolderSimple";
import { GitBranchRegularIcon } from "alouette-icons/phosphor-icons/GitBranch";
import { GitPullRequestRegularIcon } from "alouette-icons/phosphor-icons/GitPullRequest";
import type { ReactNode } from "react";
import { useState } from "react";
import { usePrStatusAccent } from "../prStatus.ts";
import {
  branchTrackParts,
  checkoutSummaryParts,
} from "../services/checkoutSummary.ts";
import type {
  PlacedRow,
  RepoSidebarRow,
  RepoSidebarSection,
} from "../services/repoSidebarRows.ts";
import {
  matchesRepoSidebarSearch,
  placeRepoSidebarRows,
  repoSidebarRowKey,
} from "../services/repoSidebarRows.ts";
import { worktreeLockLabel } from "../services/worktreeLockLabel.ts";
import type { CheckoutRead } from "./checkout-view.tsx";
import { PersonAvatar } from "./pull-request-conversation-person.tsx";

const shownWorktrees = 8;
const shownBranches = 12;
const shownFinished = 5;
const shownPullRequests = 8;

/** What the screen beside the sidebar shows: a worktree's checkout, or a branch no worktree has out. */
export type RepoSelection =
  | { kind: "worktree"; path: string }
  | { kind: "branch"; name: string };

const folderName = (path: string): string =>
  path.split(/[/\\]/).findLast((part) => part !== "") ?? path;

interface LoadingProps {
  expectedDurationMs: number;
}

function Loading({ expectedDurationMs }: LoadingProps): ReactNode {
  return (
    <View className="items-center py-l">
      <IndeterminateCircularProgress
        loading
        expectedDurationMs={expectedDurationMs}
      />
    </View>
  );
}

interface SidebarRowProps {
  selected: boolean;
  "aria-label": string;
  onPress: () => void;
  children: ReactNode;
}

/** The sidebar's material: flat on its ground, the selected row raised, as `SidebarNav` draws them. */
function SidebarRow({
  selected,
  "aria-label": ariaLabel,
  onPress,
  children,
}: SidebarRowProps): ReactNode {
  return (
    <PressableBox
      variant={selected ? "tonal" : "soft"}
      accessibilityState={{ selected }}
      aria-label={ariaLabel}
      className="gap-xxs rounded-sm px-sm py-xs"
      onPress={onPress}
    >
      {children}
    </PressableBox>
  );
}

interface OpenPullRequestBadgeProps {
  pullRequest: OpenPullRequest;
}

function OpenPullRequestBadge({
  pullRequest,
}: OpenPullRequestBadgeProps): ReactNode {
  return (
    <Badge
      accent={pullRequest.isDraft ? "neutral" : "success"}
      variant="outlined"
      size="sm"
    >
      {`#${String(pullRequest.number)}${pullRequest.isDraft ? " draft" : ""}`}
    </Badge>
  );
}

interface SettledPullRequestBadgeProps {
  pullRequest: BranchPullRequest;
}

function SettledPullRequestBadge({
  pullRequest,
}: SettledPullRequestBadgeProps): ReactNode {
  const mergedAccent = usePrStatusAccent("merged");
  const closedAccent = usePrStatusAccent("closed");
  const number = `#${String(pullRequest.number)}`;
  if (pullRequest.state === "MERGED") {
    return (
      <Badge accent={mergedAccent} variant="outlined" size="sm">
        {`${number} merged`}
      </Badge>
    );
  }
  return (
    <Badge accent={closedAccent} variant="outlined" size="sm">
      {`${number} closed`}
    </Badge>
  );
}

interface BranchPullRequestBadgeProps {
  pullRequest: OpenPullRequest | null;
  settledPullRequest: BranchPullRequest | null;
}

function BranchPullRequestBadge({
  pullRequest,
  settledPullRequest,
}: BranchPullRequestBadgeProps): ReactNode {
  if (pullRequest !== null) {
    return <OpenPullRequestBadge pullRequest={pullRequest} />;
  }
  return settledPullRequest === null ? null : (
    <SettledPullRequestBadge pullRequest={settledPullRequest} />
  );
}

interface BranchNameProps {
  children: string;
}

function BranchName({ children }: BranchNameProps): ReactNode {
  return (
    <Text className="font-mono-bold text-sm" numberOfLines={2}>
      {children}
    </Text>
  );
}

interface RowDetailsProps {
  badges?: ReactNode;
  parts: string[];
}

function RowDetails({ badges, parts }: RowDetailsProps): ReactNode {
  return (
    <View className="flex-row items-center gap-xs">
      {badges}
      <Text className="min-w-0 flex-1 text-xs text-muted" numberOfLines={1}>
        {parts.join(" · ")}
      </Text>
    </View>
  );
}

const worktreeStatusParts = (
  status: CheckoutStatus | null | undefined,
): string[] => {
  if (status === undefined) return [];
  return status === null ? ["status unreadable"] : checkoutSummaryParts(status);
};

interface WorktreeItemProps {
  worktree: CheckoutWorktree;
  status: CheckoutStatus | null | undefined;
  pullRequest: OpenPullRequest | null;
  selected: boolean;
  onSelect: (worktree: CheckoutWorktree) => void;
}

/** A worktree whose directory is gone opens nothing: git would prune it. */
function WorktreeItem({
  worktree,
  status,
  pullRequest,
  selected,
  onSelect,
}: WorktreeItemProps): ReactNode {
  const name = worktree.branch ?? "detached HEAD";
  const folder = folderName(worktree.path);
  const lockLabel = worktreeLockLabel(worktree);

  if (worktree.prunable) {
    return (
      <View className="gap-xxs px-sm py-xs opacity-60">
        <BranchName>{name}</BranchName>
        <RowDetails parts={["directory gone", folder]} />
      </View>
    );
  }
  return (
    <SidebarRow
      selected={selected}
      aria-label={`Open the checkout of ${worktree.branch ?? "a detached HEAD"} at ${worktree.path}`}
      onPress={() => {
        onSelect(worktree);
      }}
    >
      <BranchName>{name}</BranchName>
      <RowDetails
        badges={
          pullRequest === null ? null : (
            <OpenPullRequestBadge pullRequest={pullRequest} />
          )
        }
        parts={[
          ...(worktree.main ? ["main checkout"] : []),
          ...worktreeStatusParts(status),
          folder,
        ]}
      />
      {lockLabel === null ? null : (
        <Text className="text-xs text-muted" numberOfLines={2}>
          {lockLabel}
        </Text>
      )}
    </SidebarRow>
  );
}

interface BranchItemProps {
  branch: CheckoutBranch;
  pullRequest: OpenPullRequest | null;
  settledPullRequest: BranchPullRequest | null;
  selected: boolean;
  onSelect: (branch: string) => void;
}

function BranchItem({
  branch,
  pullRequest,
  settledPullRequest,
  selected,
  onSelect,
}: BranchItemProps): ReactNode {
  return (
    <SidebarRow
      selected={selected}
      aria-label={`Open the branch ${branch.name}`}
      onPress={() => {
        onSelect(branch.name);
      }}
    >
      <BranchName>{branch.name}</BranchName>
      <RowDetails
        badges={
          <BranchPullRequestBadge
            pullRequest={pullRequest}
            settledPullRequest={settledPullRequest}
          />
        }
        parts={[
          ...(branch.merged ? ["merged"] : []),
          ...(branch.upstreamGone ? ["remote branch deleted"] : []),
          ...branchTrackParts(branch),
          formatRelativeDate(branch.lastCommit.committedAt),
        ]}
      />
    </SidebarRow>
  );
}

/** A fork's head is named with its owner, as GitHub does. */
const headLabel = (ownerRepo: string, pullRequest: OpenPullRequest): string => {
  const headOwner = pullRequest.headOwnerRepo?.split("/")[0] ?? null;
  const owner = ownerRepo.split("/")[0] ?? "";
  if (headOwner === null || headOwner.toLowerCase() === owner.toLowerCase()) {
    return pullRequest.headRefName;
  }
  return `${headOwner}:${pullRequest.headRefName}`;
};

interface PullRequestItemProps {
  ownerRepo: string;
  pullRequest: OpenPullRequest;
  selected: boolean;
  onOpen: (number: number) => void;
}

function PullRequestItem({
  ownerRepo,
  pullRequest,
  selected,
  onOpen,
}: PullRequestItemProps): ReactNode {
  return (
    <SidebarRow
      selected={selected}
      aria-label={`Open pull request #${String(pullRequest.number)}: ${pullRequest.title}`}
      onPress={() => {
        onOpen(pullRequest.number);
      }}
    >
      <View className="flex-row items-center gap-xs">
        <PersonAvatar
          person={
            pullRequest.author === null
              ? null
              : {
                  login: pullRequest.author,
                  avatarUrl: pullRequest.authorAvatarUrl,
                }
          }
        />
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-xs">
            <OpenPullRequestBadge pullRequest={pullRequest} />
            <Text className="min-w-0 flex-1 text-sm" numberOfLines={1}>
              {pullRequest.title}
            </Text>
          </View>
          <Text className="font-mono text-xs text-muted" numberOfLines={1}>
            {`${headLabel(ownerRepo, pullRequest)} · ${pullRequest.author ?? "ghost"} · ${formatRelativeDate(pullRequest.updatedAt)}`}
          </Text>
        </View>
      </View>
    </SidebarRow>
  );
}

type SidebarEntry = HeldEntry<PlacedRow>;

interface SidebarRowsProps {
  entries: SidebarEntry[];
  /** past this many, the rest waits behind a press */
  limit: number;
  isSelected: (row: RepoSidebarRow) => boolean;
  renderRow: (row: RepoSidebarRow) => ReactNode;
}

function SidebarRows({
  entries,
  limit,
  isSelected,
  renderRow,
}: SidebarRowsProps): ReactNode {
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll
    ? entries
    : entries.filter(
        (entry, index) => index < limit || isSelected(entry.item.row),
      );
  const hidden = entries.length - shown.length;
  return (
    <>
      <View className="gap-xxs">
        {shown.map((entry) => (
          <HeldListItem key={entry.key} entry={entry}>
            {renderRow(entry.item.row)}
          </HeldListItem>
        ))}
      </View>
      {hidden === 0 ? null : (
        <View className="flex-row">
          <Button
            text={`Show ${String(hidden)} more`}
            accent="neutral"
            variant="soft"
            size="sm"
            onPress={() => {
              setShowsAll(true);
            }}
          />
        </View>
      )}
    </>
  );
}

interface SidebarSectionProps {
  title: string;
  icon: SVGIconElement;
  action?: ReactNode;
  children: ReactNode;
}

function SidebarSection({
  title,
  icon,
  action,
  children,
}: SidebarSectionProps): ReactNode {
  return (
    <View className="gap-xs">
      <View className="flex-row flex-wrap items-center justify-between gap-xs">
        <SectionTitle icon={icon}>{title}</SectionTitle>
        {action}
      </View>
      {children}
    </View>
  );
}

function SidebarHint({ children }: { children: string }): ReactNode {
  return <Text className="px-sm text-sm text-muted">{children}</Text>;
}

interface SidebarSectionsProps {
  ownerRepo: string;
  rows: PlacedRow[];
  bare: boolean;
  search: string;
  pulls: CheckoutRead<OpenPullRequestsResponse>;
  selection: RepoSelection | null;
  selectedPullRequest: number | null;
  onSelectWorktree: (worktree: CheckoutWorktree) => void;
  onSelectBranch: (branch: string) => void;
  onOpenPullRequest: (number: number) => void;
  cleanupAction?: ReactNode;
}

function SidebarSections({
  ownerRepo,
  rows,
  bare,
  search,
  pulls,
  selection,
  selectedPullRequest,
  onSelectWorktree,
  onSelectBranch,
  onOpenPullRequest,
  cleanupAction,
}: SidebarSectionsProps): ReactNode {
  const searching = search.trim() !== "";
  const entries = useHeldList({
    items: searching
      ? rows.filter((row) => matchesRepoSidebarSearch(row, search))
      : rows,
    keyOf: repoSidebarRowKey,
    placementOf: ({ section }) => section,
  });
  const entriesOf = (section: RepoSidebarSection): SidebarEntry[] =>
    entries.filter(({ placement }) => placement === section);
  const worktrees = entriesOf("worktrees");
  const branches = entriesOf("branches");
  const cleanup = entriesOf("cleanup");
  const pullRequests = entriesOf("pullRequests");
  const unlisted =
    pulls.value === null
      ? 0
      : pulls.value.totalCount - pulls.value.pullRequests.length;

  const isSelected = (row: RepoSidebarRow): boolean => {
    if (row.kind === "pullRequest") {
      return selectedPullRequest === row.pullRequest.number;
    }
    if (row.kind === "worktree") {
      return (
        selection?.kind === "worktree" && selection.path === row.worktree.path
      );
    }
    return selection?.kind === "branch" && selection.name === row.branch.name;
  };
  const renderRow = (row: RepoSidebarRow): ReactNode => {
    if (row.kind === "worktree") {
      return (
        <WorktreeItem
          worktree={row.worktree}
          status={row.status}
          pullRequest={row.pullRequest}
          selected={isSelected(row)}
          onSelect={onSelectWorktree}
        />
      );
    }
    if (row.kind === "branch") {
      return (
        <BranchItem
          branch={row.branch}
          pullRequest={row.pullRequest}
          settledPullRequest={row.settledPullRequest}
          selected={isSelected(row)}
          onSelect={onSelectBranch}
        />
      );
    }
    return (
      <PullRequestItem
        ownerRepo={ownerRepo}
        pullRequest={row.pullRequest}
        selected={isSelected(row)}
        onOpen={onOpenPullRequest}
      />
    );
  };
  const rowsProps = { isSelected, renderRow };

  if (searching && entries.length === 0) {
    return (
      <SidebarHint>No worktree, branch or pull request matches.</SidebarHint>
    );
  }

  return (
    <View className="gap-l">
      {searching && worktrees.length === 0 ? null : (
        <SidebarSection
          title={`Worktrees (${String(worktrees.length)})`}
          icon={<FolderSimpleRegularIcon />}
        >
          {bare ? (
            <SidebarHint>
              This repository is bare: no checkout has its files.
            </SidebarHint>
          ) : null}
          <SidebarRows
            entries={worktrees}
            limit={searching ? Infinity : shownWorktrees}
            {...rowsProps}
          />
        </SidebarSection>
      )}
      {searching && branches.length === 0 ? null : (
        <SidebarSection
          title={`Branches (${String(branches.length)})`}
          icon={<GitBranchRegularIcon />}
        >
          {branches.length === 0 ? (
            <SidebarHint>
              No branch in progress outside the worktrees.
            </SidebarHint>
          ) : null}
          <SidebarRows
            entries={branches}
            limit={searching ? Infinity : shownBranches}
            {...rowsProps}
          />
        </SidebarSection>
      )}
      {cleanup.length === 0 ? null : (
        <SidebarSection
          title={`Finished (${String(cleanup.length)})`}
          icon={<BroomRegularIcon />}
          action={cleanupAction}
        >
          <SidebarRows
            entries={cleanup}
            limit={searching ? Infinity : shownFinished}
            {...rowsProps}
          />
        </SidebarSection>
      )}
      {searching && pullRequests.length === 0 ? null : (
        <SidebarSection
          title="Pull requests without a local branch"
          icon={<GitPullRequestRegularIcon />}
        >
          {pulls.error === null ? null : (
            <WarningMessage>
              {`Could not read the open pull requests: ${pulls.error}`}
            </WarningMessage>
          )}
          {pulls.value === null && pulls.error === null ? (
            <Loading expectedDurationMs={1000} />
          ) : null}
          {pulls.value !== null && pullRequests.length === 0 ? (
            <SidebarHint>
              Every open pull request has its branch here.
            </SidebarHint>
          ) : null}
          <SidebarRows
            entries={pullRequests}
            limit={searching ? Infinity : shownPullRequests}
            {...rowsProps}
          />
          {unlisted > 0 ? (
            <SidebarHint>
              {`${pluralOf(unlisted, "older pull request")} not listed`}
            </SidebarHint>
          ) : null}
        </SidebarSection>
      )}
    </View>
  );
}

export interface RepoSidebarProps {
  ownerRepo: string;
  /** the local branches and the worktrees, from git */
  branches: CheckoutRead<CheckoutBranchesResponse>;
  /** what each worktree holds, read after the branches; null while it is read */
  worktreeStatuses: CheckoutWorktreeStatus[] | null;
  /** the open pull requests, from GitHub: a failure only loses their badges */
  pulls: CheckoutRead<OpenPullRequestsResponse>;
  /** the merged or closed pull request of local branches, e.g. from reviewflow */
  settledPullRequests?: SettledBranchPullRequest[];
  selection: RepoSelection | null;
  /** the pull request open beside the sidebar, if any */
  selectedPullRequest?: number | null;
  onSelectWorktree: (worktree: CheckoutWorktree) => void;
  /** a local branch no worktree has out, read from the listed checkout */
  onSelectBranch: (branch: string) => void;
  onOpenPullRequest: (number: number) => void;
  onReload: () => void;
  /** before the title, e.g. a back button */
  headerStart?: ReactNode;
  /** under the title, e.g. what the last removal left behind */
  notices?: ReactNode;
  /** beside the title of the finished branches, e.g. `BranchCleanupButton` */
  cleanupAction?: ReactNode;
}

/**
 * A repository as the disk has it, for picking what to work on: its
 * worktrees, the local branches no worktree has out, what is finished,
 * worktrees included, then the open pull requests no local branch carries. Held
 * still under the pointer: a commit or a fetch moves rows while it is on screen.
 */
export function RepoSidebar({
  ownerRepo,
  branches,
  worktreeStatuses,
  pulls,
  settledPullRequests = [],
  selection,
  selectedPullRequest = null,
  onSelectWorktree,
  onSelectBranch,
  onOpenPullRequest,
  onReload,
  headerStart,
  notices,
  cleanupAction,
}: RepoSidebarProps): ReactNode {
  const [search, setSearch] = useState("");
  const overview = branches.value;
  const [owner = "", name = ""] = ownerRepo.split("/");

  return (
    <View className="gap-l">
      <View className="flex-row items-center gap-sm">
        {headerStart}
        <View className="min-w-0 flex-1">
          <Text className="text-xs text-muted" numberOfLines={1}>
            {owner}
          </Text>
          <Text
            role="heading"
            aria-level={1}
            aria-label={ownerRepo}
            className="font-heading-extrabold text-xl"
            numberOfLines={1}
          >
            {name}
          </Text>
        </View>
        <TooltipIconButton
          icon={<ArrowsClockwiseRegularIcon />}
          size="sm"
          variant="soft"
          accent="neutral"
          aria-label="Read the repository again"
          disabledReason={branches.loading || pulls.loading ? "Reading…" : null}
          onPress={onReload}
        />
      </View>
      {notices}
      {branches.error === null ? null : (
        <WarningMessage>{branches.error}</WarningMessage>
      )}
      {overview === null && branches.error === null ? (
        <Loading expectedDurationMs={100} />
      ) : null}
      {overview === null ? null : (
        <>
          <DensityScope density="compact">
            <InputSearch
              aria-label="Search worktrees, branches and pull requests"
              placeholder="Branch, folder or pull request"
              value={search}
              onValueChange={setSearch}
            />
          </DensityScope>
          <ListHoldScope>
            <SidebarSections
              ownerRepo={ownerRepo}
              rows={placeRepoSidebarRows({
                ownerRepo,
                overview,
                statuses: worktreeStatuses,
                pullRequests: pulls.value?.pullRequests ?? [],
                settledPullRequests,
              })}
              bare={overview.worktrees.length === 0}
              search={search}
              pulls={pulls}
              selection={selection}
              selectedPullRequest={selectedPullRequest}
              cleanupAction={cleanupAction}
              onSelectWorktree={onSelectWorktree}
              onSelectBranch={onSelectBranch}
              onOpenPullRequest={onOpenPullRequest}
            />
          </ListHoldScope>
        </>
      )}
    </View>
  );
}
