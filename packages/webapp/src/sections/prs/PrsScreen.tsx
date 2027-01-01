import type {
  MyPrsList,
  OrgSummary,
  PrBucket,
  PrFilters,
  PrRowDialogAction,
  PrStateFilter,
  PrSummary,
  UserSummary,
} from "@reviewflow/modules";
import {
  buildPrFilterOptions,
  hasActivePrFilters,
  prBucketsInOrder,
} from "@reviewflow/modules";
import {
  EmptyState,
  ExternalLinkButton,
  InfoMessage,
  ListHoldScope,
  View,
  useHeldList,
} from "alouette";
import { FunnelRegularIcon } from "alouette-icons/phosphor-icons/Funnel";
import { GitMergeRegularIcon } from "alouette-icons/phosphor-icons/GitMerge";
import { TrayRegularIcon } from "alouette-icons/phosphor-icons/Tray";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { reviewflowName } from "#/reviewflowName.ts";
import { getScreenLiveUpdatesPausedBy } from "#/services/getScreenLiveUpdatesPausedBy.ts";
import { PrBucketSection } from "./PrBucketSection.tsx";
import { PrBuckets } from "./PrBuckets.tsx";
import { PrsEmptyState } from "./PrsEmptyState.tsx";
import { PrsFilters } from "./PrsFilters.tsx";
import { buildPrAccounts } from "./prAccounts.ts";
import type { PrBucketResource } from "./prBucketRows.ts";
import {
  closedDayOfRow,
  hasBucketContent,
  prBucketRowKey,
  selectPrBucketRows,
} from "./prBucketRows.ts";

const installUrl = `https://github.com/apps/${reviewflowName}/installations/new`;

interface PrsScreenProps {
  me: ResourceResult<UserSummary | null, Record<string, never>>;
  orgs: ResourceResult<OrgSummary[], Record<string, never>>;
  selectedAccountLogin: string | undefined;
  prsByBucket: Record<PrBucket, PrBucketResource>;
  closedPrs: PrBucketResource;
  /** the account filter is still unresolved, so no bucket has been queried yet */
  pending: boolean;
  state: PrStateFilter;
  filters: PrFilters;
  onSelectAccountLogin: (accountLogin: string | undefined) => void;
  onStateChange: (state: PrStateFilter) => void;
  onFiltersChange: (filters: PrFilters) => void;
  onSelectPr: (pr: PrSummary, bucket: MyPrsList) => void;
  /** must reject on failure: the row's button renders the message itself */
  onStartReview: (pr: PrSummary, bucket: MyPrsList) => Promise<void>;
  onReviewChanges: (pr: PrSummary, bucket: MyPrsList) => void;
  /** must reject on failure: the row's button renders the message itself */
  onEnableAutoMerge: (
    pr: PrSummary,
    options: { withSkipCi: boolean },
  ) => Promise<void>;
  /** asks to confirm the action, in a dialog that outlives the row */
  onOpenDialog: (
    action: PrRowDialogAction,
    pr: PrSummary,
    bucket: MyPrsList,
  ) => void;
}

function PrsNoMatch(): ReactNode {
  return (
    <EmptyState icon={<FunnelRegularIcon />} title="No match">
      No pull request matches these filters.
    </EmptyState>
  );
}

interface PrsClosedListProps {
  closedPrs: PrBucketResource;
  pending: boolean;
  filters: PrFilters;
  currentUserLogin: string | undefined;
  onSelectPr: (pr: PrSummary, bucket: MyPrsList) => void;
}

function PrsClosedRows({
  closedPrs,
  pending,
  filters,
  currentUserLogin,
  onSelectPr,
}: PrsClosedListProps): ReactNode {
  const rows = selectPrBucketRows({
    bucket: "closed",
    prs: closedPrs,
    pending,
    filters,
  });
  const entries = useHeldList({
    items: rows,
    keyOf: prBucketRowKey,
    placementOf: closedDayOfRow,
  });

  return (
    <PrBucketSection
      splitByDay
      title="Closed pull requests"
      icon={<GitMergeRegularIcon />}
      prs={closedPrs}
      pending={pending}
      entries={entries}
      listed={rows.length}
      showPassedChecks={false}
      currentUserLogin={currentUserLogin}
      onSelectPr={onSelectPr}
    />
  );
}

function PrsClosedList(props: PrsClosedListProps): ReactNode {
  const { closedPrs, pending, filters } = props;
  if (hasBucketContent(closedPrs, pending, filters)) {
    // remounted once read: see PrBuckets' `key`
    return <PrsClosedRows key={String(closedPrs.fetched)} {...props} />;
  }
  if (hasActivePrFilters(filters)) return <PrsNoMatch />;

  return (
    <EmptyState icon={<TrayRegularIcon />} title="No closed pull requests">
      The pull requests you created, are assigned to or reviewed are listed here
      once closed.
    </EmptyState>
  );
}

export function PrsScreen({
  me,
  orgs,
  selectedAccountLogin,
  prsByBucket,
  closedPrs,
  pending,
  state,
  filters,
  onSelectAccountLogin,
  onStateChange,
  onFiltersChange,
  onSelectPr,
  onStartReview,
  onReviewChanges,
  onEnableAutoMerge,
  onOpenDialog,
}: PrsScreenProps): ReactNode {
  const hasOpenPrs = prBucketsInOrder.some((bucket) =>
    hasBucketContent(prsByBucket[bucket], pending, filters),
  );
  const readBuckets = prBucketsInOrder
    .map((bucket) => (prsByBucket[bucket].fetched ? "1" : "0"))
    .join("");
  const openEmptyState = hasActivePrFilters(filters) ? (
    <PrsNoMatch />
  ) : (
    <PrsEmptyState />
  );

  const shownResources =
    state === "closed" ? [closedPrs] : Object.values(prsByBucket);
  const loadedPrs = shownResources.flatMap((resource) =>
    resource.fetched ? resource.data : [],
  );

  return (
    <Screen
      title="Pull requests"
      liveUpdatesPausedBy={getScreenLiveUpdatesPausedBy([
        me,
        orgs,
        ...shownResources,
      ])}
    >
      <ResourceView resource={me}>
        {(user) => (
          <ResourceView resource={orgs}>
            {(orgList) => {
              const accounts = buildPrAccounts(user, orgList);

              if (accounts.length === 0) {
                return (
                  <View className="gap-m md:max-w-[560px]">
                    <InfoMessage>
                      Nothing installed yet. Install reviewflow on your github
                      account or organization to see your pull requests here.
                    </InfoMessage>
                    <View className="flex-row">
                      <ExternalLinkButton
                        href={installUrl}
                        text={`Install ${reviewflowName}`}
                      />
                    </View>
                  </View>
                );
              }

              return (
                <View className="gap-l">
                  <PrsFilters
                    accounts={accounts}
                    selectedAccountLogin={selectedAccountLogin}
                    state={state}
                    filters={filters}
                    options={buildPrFilterOptions(loadedPrs, filters)}
                    onSelectAccountLogin={onSelectAccountLogin}
                    onStateChange={onStateChange}
                    onFiltersChange={onFiltersChange}
                  />

                  <ListHoldScope>
                    {state === "closed" ? (
                      <PrsClosedList
                        closedPrs={closedPrs}
                        pending={pending}
                        filters={filters}
                        currentUserLogin={user?.login}
                        onSelectPr={onSelectPr}
                      />
                    ) : null}

                    {state === "open" && !hasOpenPrs ? openEmptyState : null}

                    {state === "open" && hasOpenPrs ? (
                      <PrBuckets
                        key={readBuckets}
                        prsByBucket={prsByBucket}
                        pending={pending}
                        filters={filters}
                        currentUser={user ?? undefined}
                        onSelectPr={onSelectPr}
                        onStartReview={onStartReview}
                        onReviewChanges={onReviewChanges}
                        onEnableAutoMerge={onEnableAutoMerge}
                        onOpenDialog={onOpenDialog}
                      />
                    ) : null}
                  </ListHoldScope>
                </View>
              );
            }}
          </ResourceView>
        )}
      </ResourceView>
    </Screen>
  );
}
