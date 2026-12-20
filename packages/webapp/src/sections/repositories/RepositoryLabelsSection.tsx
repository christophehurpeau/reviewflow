import type {
  MissingRepositoryLabel,
  RepositoryLabel,
  RepositoryLabelConfig,
} from "@reviewflow/modules";
import {
  Badge,
  Box,
  ErrorMessage,
  InfoMessage,
  SectionTitle,
  Text,
  View,
} from "alouette";
import type { ReactNode } from "react";
import { LabelPill } from "#/components/label-pill.tsx";
import { SkeletonList } from "#/components/skeleton.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import { labelRoleTitle } from "#/sections/account-options/labelRoleTexts.ts";
import type { RepositoryLabelsState } from "./useRepositoryLabels.ts";

interface LabelConfigBadgesProps {
  config: RepositoryLabelConfig | null;
}

function LabelConfigBadges({ config }: LabelConfigBadgesProps): ReactNode {
  if (config === null) {
    return (
      <Text className="text-sm text-muted">Not in the account's labels</Text>
    );
  }
  if (config.kind === "toRemove") {
    return (
      <Badge size="sm" accent="danger">
        Deleted at the next sync
      </Badge>
    );
  }
  const outdated = config.upToDate ? null : (
    <Badge size="sm" accent="warning">
      Updated at the next sync
    </Badge>
  );
  if (config.kind === "role") {
    return (
      <>
        <Badge size="sm" accent="brand">
          {labelRoleTitle(config.role)}
        </Badge>
        {outdated}
      </>
    );
  }
  return (
    <>
      <Badge size="sm" accent="info">
        Account label
      </Badge>
      {outdated}
    </>
  );
}

interface LabelRowProps {
  label: RepositoryLabel;
}

function LabelRow({ label }: LabelRowProps): ReactNode {
  return (
    <View className="gap-xxs">
      <View className="flex-row flex-wrap items-center gap-sm">
        <LabelPill name={label.name} color={label.color} />
        <LabelConfigBadges config={label.config} />
      </View>
      {label.description ? (
        <Text className="text-sm text-muted">{label.description}</Text>
      ) : null}
    </View>
  );
}

interface MissingLabelRowProps {
  missing: MissingRepositoryLabel;
}

function MissingLabelRow({ missing }: MissingLabelRowProps): ReactNode {
  const { definition, role } = missing;
  return (
    <View className="flex-row flex-wrap items-center gap-sm">
      <LabelPill name={definition.name} color={definition.color} />
      {role ? (
        <Badge size="sm" accent="brand">
          {labelRoleTitle(role)}
        </Badge>
      ) : (
        <Badge size="sm" accent="info">
          Account label
        </Badge>
      )}
    </View>
  );
}

export interface RepositoryLabelsSectionProps {
  state: RepositoryLabelsState;
}

function RepositoryLabelsContent({
  state,
}: RepositoryLabelsSectionProps): ReactNode {
  if (state.status === "loading") return <SkeletonList />;
  if (state.status === "failed") {
    return <ErrorMessage>{errorToMessage(state.error)}</ErrorMessage>;
  }

  const { labels, missing, syncPending } = state.labels;
  return (
    <View className="gap-m">
      {syncPending ? (
        <InfoMessage>
          The account's labels changed: this repository waits for its labels to
          be synced.
        </InfoMessage>
      ) : null}
      <Box className="surface surface-md gap-m">
        {labels.length === 0 ? (
          <Text className="text-muted">This repository has no label.</Text>
        ) : (
          labels.map((label) => <LabelRow key={label.id} label={label} />)
        )}
      </Box>
      {missing.length > 0 ? (
        <View className="gap-sm">
          <Text className="font-body-bold">Created at the next sync</Text>
          <Box className="surface surface-md gap-m">
            {missing.map((missingLabel) => (
              <MissingLabelRow
                key={missingLabel.definition.name}
                missing={missingLabel}
              />
            ))}
          </Box>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The labels of the repository, each with what the account's labels make of
 * it: a role of the bot, a label it keeps, one it deletes, or one it leaves
 * alone. Those the repository lacks are listed apart.
 */
export function RepositoryLabelsSection({
  state,
}: RepositoryLabelsSectionProps): ReactNode {
  return (
    <View className="gap-m">
      <SectionTitle>Labels</SectionTitle>
      <RepositoryLabelsContent state={state} />
    </View>
  );
}
