import type { CheckoutRepo, CheckoutStatus } from "@reviewflow/sdk";
import { pluralOf, pullRefusal } from "@reviewflow/sdk";
import type { HeldEntry, SVGIconElement } from "alouette";
import {
  Box,
  Code,
  HeldListItem,
  Icon,
  ListHoldScope,
  PressableListItem,
  SectionTitle,
  Text,
  View,
  useHeldList,
} from "alouette";
import { FolderSimpleRegularIcon } from "alouette-icons/phosphor-icons/FolderSimple";
import { GitBranchRegularIcon } from "alouette-icons/phosphor-icons/GitBranch";
import { PencilSimpleLineRegularIcon } from "alouette-icons/phosphor-icons/PencilSimpleLine";
import { WarningRegularIcon } from "alouette-icons/phosphor-icons/Warning";
import type { ReactNode } from "react";
import { useState } from "react";
import { checkoutSummaryParts } from "../services/checkoutSummary.ts";
import type {
  RepoListItem,
  RepoListSectionKey,
} from "../services/repoListSections.ts";
import {
  repoListSectionOf,
  sortRepoListItems,
} from "../services/repoListSections.ts";
import { CheckoutPullButton } from "./checkout-sync-buttons.tsx";

interface UnusableRepoRowProps {
  repo: CheckoutRepo;
}

function UnusableRepoRow({ repo }: UnusableRepoRowProps): ReactNode {
  return (
    <Box className="surface surface-sm gap-xxs">
      <Text className="font-body-bold">{repo.ownerRepo}</Text>
      <Text className="text-sm text-muted">{repo.problem}</Text>
    </Box>
  );
}

/** `behind` is left out: the Pull button says it. */
const rowSummaryParts = (
  repo: CheckoutRepo,
  status: CheckoutStatus | null | undefined,
): string[] => [
  ...(status === null ? ["status unreadable"] : []),
  ...(status ? checkoutSummaryParts({ ...status, behind: 0 }) : []),
  ...(repo.linkedWorktrees === 0
    ? []
    : [pluralOf(repo.linkedWorktrees, "other worktree", "other worktrees")]),
];

interface RepoRowProps extends RepoListItem {
  onOpen: (ownerRepo: string) => void;
  onPull: (ownerRepo: string) => Promise<void>;
  onPullDone: (ownerRepo: string) => void;
}

function RepoRow({
  repo,
  status,
  onOpen,
  onPull,
  onPullDone,
}: RepoRowProps): ReactNode {
  if (repo.problem !== null) return <UnusableRepoRow repo={repo} />;
  const { ownerRepo } = repo;
  const parts = rowSummaryParts(repo, status);
  const pullable = status ? pullRefusal(status) === null : false;

  return (
    <PressableListItem
      // a link row would nest the Pull button inside it
      role={pullable ? "listitem" : "link"}
      aria-label={`Open ${ownerRepo}`}
      actions={
        pullable && status ? (
          <CheckoutPullButton
            status={status}
            name={ownerRepo}
            onPull={() => onPull(ownerRepo)}
            onDone={() => {
              onPullDone(ownerRepo);
            }}
          />
        ) : undefined
      }
      onPress={() => {
        onOpen(ownerRepo);
      }}
    >
      <View className="gap-xxs">
        <View className="flex-row flex-wrap items-center gap-x-sm gap-y-xxs">
          <Text className="font-body-bold">{ownerRepo}</Text>
          <View className="min-w-0 flex-row items-center gap-xxs">
            <Icon icon={<GitBranchRegularIcon />} size={14} />
            <Text className="min-w-0 text-sm" numberOfLines={1}>
              <Code>{repo.branch ?? "detached HEAD"}</Code>
            </Text>
          </View>
          {parts.length === 0 ? null : (
            <Text className="text-sm text-muted">{parts.join(" · ")}</Text>
          )}
        </View>
        <Text className="font-mono text-xs text-muted" numberOfLines={1}>
          {repo.path}
        </Text>
      </View>
    </PressableListItem>
  );
}

type RepoEntry = HeldEntry<RepoListItem>;

interface RepoSectionProps {
  title: string;
  icon: SVGIconElement;
  entries: RepoEntry[];
  renderRow: (entry: RepoEntry) => ReactNode;
}

function RepoSection({
  title,
  icon,
  entries,
  renderRow,
}: RepoSectionProps): ReactNode {
  if (entries.length === 0) return null;
  return (
    <View className="gap-xs">
      <SectionTitle icon={icon}>
        {`${title} (${String(entries.length)})`}
      </SectionTitle>
      {entries.map(renderRow)}
    </View>
  );
}

const unsorted = "unsorted";
type Placement = RepoListSectionKey | typeof unsorted;

export interface RepoListProps {
  items: RepoListItem[];
  onOpen: (ownerRepo: string) => void;
  onPull: (ownerRepo: string) => Promise<void>;
  /** after every pull, succeeded or not */
  onPullDone: (ownerRepo: string) => void;
}

function RepoSections({ items, ...rowProps }: RepoListProps): ReactNode {
  // sorted at once when every status is there, never row by row as they come;
  // from then on a repository just found waits among the others
  const [sorted, setSorted] = useState(false);
  const allRead = items.every(
    ({ repo, status }) => repo.problem !== null || status !== undefined,
  );
  if (!sorted && allRead) setSorted(true);

  const entries = useHeldList({
    items: sorted ? sortRepoListItems(items) : items,
    keyOf: ({ repo }) => repo.ownerRepo,
    placementOf: (item) => (sorted ? repoListSectionOf(item) : unsorted),
  });
  const renderRow = (entry: RepoEntry): ReactNode => (
    <HeldListItem key={entry.key} entry={entry}>
      <RepoRow {...entry.item} {...rowProps} />
    </HeldListItem>
  );
  const entriesOf = (placement: Placement): RepoEntry[] =>
    entries.filter((entry) => entry.placement === placement);
  const unsortedEntries = entriesOf(unsorted);

  return (
    <View className="gap-l">
      {unsortedEntries.length === 0 ? null : (
        <View className="gap-xs">{unsortedEntries.map(renderRow)}</View>
      )}
      <RepoSection
        title="In progress"
        icon={<PencilSimpleLineRegularIcon />}
        entries={entriesOf("inProgress")}
        renderRow={renderRow}
      />
      <RepoSection
        title="Other repositories"
        icon={<FolderSimpleRegularIcon />}
        entries={entriesOf("others")}
        renderRow={renderRow}
      />
      <RepoSection
        title="Cannot be opened"
        icon={<WarningRegularIcon />}
        entries={entriesOf("unusable")}
        renderRow={renderRow}
      />
    </View>
  );
}

/**
 * The checkouts, those holding work that exists nowhere else first, the
 * others by their last commit. Held still under the pointer: a status read, a
 * scan or a pull moves rows from one section to another.
 */
export function RepoList(props: RepoListProps): ReactNode {
  return (
    <ListHoldScope>
      <RepoSections {...props} />
    </ListHoldScope>
  );
}
