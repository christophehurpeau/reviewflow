import { formatRelativeDate } from "@reviewflow/sdk";
import {
  FilterMenu,
  RepoList,
  errorToMessage,
  matchesRepoSearch,
} from "@reviewflow/ui";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  EmptyState,
  ErrorMessage,
  IndeterminateCircularProgress,
  InputSearch,
  ScreenScrollView,
  Text,
  TooltipIconButton,
  View,
} from "alouette";
import { ArrowsClockwiseRegularIcon } from "alouette-icons/phosphor-icons/ArrowsClockwise";
import { BuildingsRegularIcon } from "alouette-icons/phosphor-icons/Buildings";
import { FolderSimpleRegularIcon } from "alouette-icons/phosphor-icons/FolderSimple";
import { MagnifyingGlassRegularIcon } from "alouette-icons/phosphor-icons/MagnifyingGlass";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { filterReposByOwner, listRepoOwners } from "#/services/repoOwners.ts";
import {
  invalidateRepo,
  syncRepo,
  useRepoListItems,
  useRepos,
  useReposScan,
} from "#/services/reposApi.ts";

const describeRepoPaths = (repoPaths: string[]): string =>
  repoPaths.length === 0 ? "no repositories folder" : repoPaths.join(", ");

/**
 * The configured checkouts and the ones found directly under `repoPaths`,
 * those with work in progress first: each opens its worktrees and branches.
 * The folders are scanned again when the last scan is old, or on demand.
 */
export default function ReposPage(): ReactNode {
  const router = useRouter();
  const params = useLocalSearchParams<{ account?: string; search?: string }>();
  const client = useQueryClient();
  const { data, error, isPending } = useRepos();
  const scan = useReposScan(data);
  const repos = data?.repos ?? [];
  const items = useRepoListItems(repos);
  // kept in the url too: the screen is unmounted while a repository is open
  const [search, setSearch] = useState(params.search ?? "");
  const owners = listRepoOwners(repos);
  // an unknown account is dropped, so a stale link still lists something
  const selectedOwner =
    params.account !== undefined && owners.includes(params.account)
      ? params.account
      : null;
  const shownRepos = new Set(
    filterReposByOwner(repos, selectedOwner).filter((repo) =>
      matchesRepoSearch(repo, search),
    ),
  );
  const shownItems = items.filter(({ repo }) => shownRepos.has(repo));

  return (
    <ScreenScrollView>
      <View className="page-container gap-l py-l">
        <View className="flex-row flex-wrap items-center gap-m">
          <Text
            role="heading"
            aria-level={1}
            className="min-w-[240px] flex-1 font-heading-extrabold text-3xl xl:text-4xl"
          >
            Repositories
          </Text>
          <View className="flex-row items-center gap-xs">
            {data === undefined ? null : (
              <Text className="text-xs text-muted">
                {scan.isFetching
                  ? "Scanning the folders…"
                  : `Folders scanned ${formatRelativeDate(data.scannedAt)}`}
              </Text>
            )}
            <TooltipIconButton
              icon={<ArrowsClockwiseRegularIcon />}
              size="sm"
              variant="soft"
              accent="neutral"
              aria-label="Scan the repositories folders again"
              disabledReason={scan.isFetching ? "Scanning…" : null}
              onPress={() => {
                // a failed scan is the query's error, shown in place
                scan.refetch().catch(() => undefined);
              }}
            />
          </View>
        </View>
        {isPending ? (
          <IndeterminateCircularProgress loading expectedDurationMs={100} />
        ) : null}
        {error === null ? null : <ErrorMessage>{error.message}</ErrorMessage>}
        {scan.error === null ? null : (
          <ErrorMessage>{errorToMessage(scan.error)}</ErrorMessage>
        )}
        {data?.repos.length === 0 ? (
          <View className="items-center gap-m">
            <EmptyState
              icon={<FolderSimpleRegularIcon />}
              title="No repository found"
            >
              {`No git checkout of a GitHub repository is directly under ${describeRepoPaths(data.repoPaths)}, and ${data.configPath} maps none.`}
            </EmptyState>
            <Link asChild href="/settings">
              <Button text="Open Settings" accent="brand" role="link" />
            </Link>
          </View>
        ) : null}
        {repos.length === 0 ? null : (
          <>
            <View className="flex-row flex-wrap items-center gap-sm">
              <View className="min-w-[240px] flex-1">
                <InputSearch
                  aria-label="Search repositories and branches"
                  placeholder="Repository or branch"
                  value={search}
                  onValueChange={(next) => {
                    setSearch(next);
                    router.setParams({
                      search: next === "" ? undefined : next,
                    });
                  }}
                />
              </View>
              {owners.length > 1 ? (
                <FilterMenu
                  label="Account"
                  allLabel="All accounts"
                  icon={<BuildingsRegularIcon />}
                  options={owners.map((owner) => ({
                    label: owner,
                    value: owner,
                  }))}
                  value={selectedOwner}
                  onChange={(account) => {
                    // not `replace`: it mounts the screen anew
                    router.setParams({ account: account ?? undefined });
                  }}
                />
              ) : null}
            </View>
            {shownItems.length === 0 ? (
              <EmptyState
                icon={<MagnifyingGlassRegularIcon />}
                title="No repository matches"
              >
                Neither a repository nor the branch it has out matches.
              </EmptyState>
            ) : (
              <RepoList
                items={shownItems}
                onOpen={(ownerRepo) => {
                  router.push({
                    pathname: "/repo",
                    params: { repo: ownerRepo },
                  });
                }}
                onPull={(ownerRepo) =>
                  syncRepo("pull", { ownerRepo, worktree: null })
                }
                onPullDone={(ownerRepo) => {
                  invalidateRepo(client, ownerRepo).catch(() => undefined);
                }}
              />
            )}
          </>
        )}
      </View>
    </ScreenScrollView>
  );
}
