import type { PrSummary } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { EyeRegularIcon } from "alouette-icons/phosphor-icons/Eye";
import { expect, fn, within } from "storybook/test";
import { StartReviewButton } from "#/components/start-review-button.tsx";
import { PrBucketSection } from "#/sections/prs/PrBucketSection.tsx";
import { Story } from "#storybook/Story.tsx";
import {
  buildPr,
  entriesOf,
  failed,
  loaded,
  loading,
} from "./prBucketFixtures.ts";
import { closedDayOfRow } from "./prBucketRows.ts";

const bucket = "requested-reviews";

const prs = [
  buildPr(412, "Fix flaky worker retry loop"),
  buildPr(415, "Scope the slack home sweep to its own org"),
];

const withLinus = [...prs, buildPr(420, "Rename a repository", "linus")];

const closedPrs: PrSummary[] = [
  {
    ...buildPr(421, "Drop the legacy slack token"),
    closedAt: new Date("2026-11-12T16:20:00Z"),
    isMerged: true,
  },
  {
    ...buildPr(418, "Batch the team embed updates"),
    closedAt: new Date("2026-11-12T09:05:00Z"),
    isMerged: true,
  },
  {
    ...buildPr(409, "Try a second webhook queue"),
    closedAt: new Date("2026-11-10T14:40:00Z"),
    isMerged: false,
  },
];

const meta = {
  component: PrBucketSection,
  parameters: {
    componentSubtitle: "One pull request bucket, with its heading and rows",
  },
  args: { title: "Requested reviews", currentUserLogin: "chris" },
  render: (args) => (
    <PrBucketSection
      {...args}
      icon={<EyeRegularIcon />}
      prs={loaded(prs)}
      entries={entriesOf({ bucket, prs: loaded(prs) })}
      listed={prs.length}
      onSelectPr={fn()}
    />
  ),
} satisfies Meta<typeof PrBucketSection>;

export default meta;

export const PreviewStory: StoryObj<typeof PrBucketSection> = {
  name: "PrBucketSection Preview",
};

export const VariantsStory: StoryObj<typeof PrBucketSection> = {
  name: "PrBucketSection Variants",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Showing 2 of 137")).toBeVisible();
    await expect(canvas.getByText("Showing 2 of 3")).toBeVisible();
    // only the capped buckets: a row held back is not a row the query cut
    await expect(canvas.getAllByText(/^Showing /)).toHaveLength(3);
  },
  render: () => (
    <Story>
      <Story.Section title="every row shown">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded(prs)}
          entries={entriesOf({ bucket, prs: loaded(prs) })}
          listed={prs.length}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="capped, more than the page holds">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded(prs, 137)}
          entries={entriesOf({ bucket, prs: loaded(prs) })}
          listed={prs.length}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="one row short of the total">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded(prs, 3)}
          entries={entriesOf({ bucket, prs: loaded(prs) })}
          listed={prs.length}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="accent">
        <PrBucketSection
          title="Changes requested"
          icon={<EyeRegularIcon />}
          accent="danger"
          prs={loaded(prs)}
          entries={entriesOf({ bucket, prs: loaded(prs) })}
          listed={prs.length}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="filtered, among the rows loaded">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded(withLinus)}
          entries={entriesOf({
            bucket,
            prs: loaded(withLinus),
            filters: { author: "linus" },
          })}
          listed={1}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="filtered, no row left: the section leaves the page">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded(prs)}
          entries={entriesOf({
            bucket,
            prs: loaded(prs),
            filters: { checks: "failed" },
          })}
          listed={0}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="the section's own control on each row">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded(prs)}
          entries={entriesOf({ bucket, prs: loaded(prs) })}
          listed={prs.length}
          renderAction={() => <StartReviewButton onStartReview={fn()} />}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="rows split by day">
        <PrBucketSection
          splitByDay
          title="Closed pull requests"
          icon={<EyeRegularIcon />}
          prs={loaded(closedPrs)}
          entries={entriesOf({
            bucket: "closed",
            prs: loaded(closedPrs),
            placementOf: closedDayOfRow,
          })}
          listed={closedPrs.length}
          showPassedChecks={false}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="held, its rows removed since: ghosts under the heading">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded([])}
          entries={entriesOf({ bucket, prs: loaded(prs), status: "gone" })}
          listed={0}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="held, a row added upstream since: not a capped bucket">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded(withLinus)}
          entries={entriesOf({ bucket, prs: loaded(prs) })}
          listed={withLinus.length}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="rows brought by the last apply">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded(prs)}
          entries={entriesOf({ bucket, prs: loaded(prs), status: "added" })}
          listed={prs.length}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="loading">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loading}
          entries={[]}
          listed={0}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="pending, the account filter is unresolved">
        <PrBucketSection
          pending
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loading}
          entries={[]}
          listed={0}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="failed">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={failed}
          entries={[]}
          listed={0}
          onSelectPr={fn()}
        />
      </Story.Section>
      <Story.Section title="empty, the section leaves the page">
        <PrBucketSection
          title="Requested reviews"
          icon={<EyeRegularIcon />}
          prs={loaded([])}
          entries={[]}
          listed={0}
          onSelectPr={fn()}
        />
      </Story.Section>
    </Story>
  ),
};
