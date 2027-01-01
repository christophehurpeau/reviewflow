import type {
  MyPrsList,
  PrSummary,
  ReviewRequestVerb,
} from "@reviewflow/modules";
import { HeldListItem, PressableListItem, Text, View } from "alouette";
import type { Accent, SVGIconElement } from "alouette";
import type { ReactNode } from "react";
import { ListSection } from "#/components/list-section.tsx";
import { PrRow } from "#/components/pr-row.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { SkeletonList } from "#/components/skeleton.tsx";
import type { PrBucketEntry, PrBucketResource } from "./prBucketRows.ts";
import { isBucketSectionShown } from "./prBucketRows.ts";

interface PrBucketSectionProps {
  title: string;
  icon: SVGIconElement;
  accent?: Accent;
  /** the bucket's read: its skeleton, its error and its total */
  prs: PrBucketResource;
  pending?: boolean;
  /** the bucket's rows as `useHeldList` holds them, filters applied */
  entries: readonly PrBucketEntry[];
  /** how many rows the bucket lists upstream under the filters, which the held entries can differ from */
  listed: number;
  /** off where the section title already states it */
  showDraft?: boolean;
  /** off where the section is about something other than the checks */
  showPassedChecks?: boolean;
  /**
   * Whether the reviewers asked again join the ones awaited; off where the
   * section title already says every row in it was asked again.
   */
  showReRequests?: boolean;
  reviewRequestVerb?: ReviewRequestVerb;
  currentUserLogin?: string;
  onSelectPr: (pr: PrSummary, bucket: MyPrsList) => void;
  /** the row's own control, if it has one */
  renderAction?: (pr: PrSummary, bucket: MyPrsList) => ReactNode;
  /** the entries' placement is their day: splits the rows under a heading per day, in their order */
  splitByDay?: boolean;
}

interface DayEntries {
  day: string;
  entries: PrBucketEntry[];
}

const groupByPlacement = (entries: readonly PrBucketEntry[]): DayEntries[] => {
  const days = new Map<string, PrBucketEntry[]>();
  for (const entry of entries) {
    const day = entry.placement ?? "";
    const ofDay = days.get(day);
    if (ofDay === undefined) days.set(day, [entry]);
    else ofDay.push(entry);
  }
  return [...days].map(([day, ofDay]) => ({ day, entries: ofDay }));
};

interface TruncatedCountProps {
  prs: PrBucketResource;
  shown: number;
}

/** the query caps its rows: without the total, a capped bucket reads as complete */
function TruncatedCount({ prs, shown }: TruncatedCountProps): ReactNode {
  if (!prs.fetched) return null;
  const total = prs.meta.total;
  if (total <= shown) return null;

  return (
    <Text className="mt-xs text-muted text-sm">
      {`Showing ${shown} of ${total}`}
    </Text>
  );
}

export function PrBucketSection({
  title,
  icon,
  accent,
  prs,
  pending = false,
  entries,
  listed,
  showDraft,
  showPassedChecks,
  showReRequests,
  reviewRequestVerb,
  currentUserLogin,
  onSelectPr,
  renderAction,
  splitByDay = false,
}: PrBucketSectionProps): ReactNode {
  if (!isBucketSectionShown(prs, pending, entries)) return null;

  const renderRow = (entry: PrBucketEntry): ReactNode => {
    const { pr, bucket } = entry.item;
    return (
      <HeldListItem key={entry.key} entry={entry}>
        <PressableListItem
          // a button row would nest the action's button inside it
          role="listitem"
          aria-label={`Open ${pr.orgLogin}/${pr.repoName}#${pr.number} ${pr.title}`}
          actions={renderAction?.(pr, bucket)}
          onPress={() => {
            onSelectPr(pr, bucket);
          }}
        >
          <PrRow
            pr={pr}
            showDraft={showDraft}
            showPassedChecks={showPassedChecks}
            showReRequests={showReRequests}
            reviewRequestVerb={reviewRequestVerb}
            currentUserLogin={currentUserLogin}
          />
        </PressableListItem>
      </HeldListItem>
    );
  };

  return (
    <ListSection title={title} icon={icon} accent={accent}>
      <ResourceView
        resource={prs}
        pending={pending}
        loading={<SkeletonList rows={2} />}
      >
        {() => (
          <View>
            {splitByDay ? (
              <View className="gap-m">
                {groupByPlacement(entries).map(({ day, entries: ofDay }) => (
                  <View key={day} className="gap-xs">
                    <Text className="text-xs font-body-bold text-muted">
                      {day}
                    </Text>
                    <View role="list" className="gap-xs">
                      {ofDay.map(renderRow)}
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View role="list" className="gap-xs">
                {entries.map(renderRow)}
              </View>
            )}
            <TruncatedCount prs={prs} shown={listed} />
          </View>
        )}
      </ResourceView>
    </ListSection>
  );
}
