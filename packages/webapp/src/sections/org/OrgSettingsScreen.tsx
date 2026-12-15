import type {
  MergeBy,
  OrgMergeByPolicy,
  OrgPersonalTokensPolicy,
  OrgSettings,
  QueryMyDmSettingsParams,
  QueryOrgMergeByPolicyParams,
  QueryOrgPersonalTokensPolicyParams,
  QueryOrgSettingsParams,
  UserDmSettingsSummary,
} from "@reviewflow/modules";
import { ActionButton, Badge, Code, InfoMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { Columns } from "#/components/columns.tsx";
import { DmSettingsList } from "#/components/dm-settings-list.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SettingsSection } from "#/components/settings-section.tsx";
import { SkeletonBlock, SkeletonSections } from "#/components/skeleton.tsx";
import { SlackConnectionCard } from "#/components/slack-connection-card.tsx";
import { TeamSilenceList } from "#/components/team-silence-list.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import type { AccountOptionsSectionsProps } from "#/sections/account-options/AccountOptionsSections.tsx";
import { AccountOptionsSections } from "#/sections/account-options/AccountOptionsSections.tsx";
import { OrgMergeBySections } from "./OrgMergeBySections.tsx";
import { PersonalTokensPolicySection } from "./PersonalTokensPolicySection.tsx";

const configRepoUrl =
  "https://github.com/christophehurpeau/reviewflow/blob/main/packages/core/src/accountConfigs";

/** everything but the login, which the screen has */
export type OrgAccountOptionsProps = Omit<
  AccountOptionsSectionsProps,
  "accountLogin"
>;

type DmSettingsResource = ResourceResult<
  UserDmSettingsSummary | undefined,
  QueryMyDmSettingsParams
>;

type PersonalTokensPolicyResource = ResourceResult<
  OrgPersonalTokensPolicy | undefined,
  QueryOrgPersonalTokensPolicyParams
>;

type MergeByPolicyResource = ResourceResult<
  OrgMergeByPolicy | undefined,
  QueryOrgMergeByPolicyParams
>;

interface DmSettingsSectionsProps {
  orgSettings: OrgSettings;
  dmSettings: DmSettingsResource;
}

function DmSettingsSections({
  orgSettings,
  dmSettings,
}: DmSettingsSectionsProps): ReactNode {
  if (orgSettings.slack.state !== "linked") {
    return (
      <InfoMessage>Link your slack account to unlock DM settings.</InfoMessage>
    );
  }

  return (
    <ResourceView
      resource={dmSettings}
      loading={<SkeletonSections sections={1} />}
    >
      {(userDmSettings) => (
        <Columns>
          <SettingsSection title="My DM settings">
            <DmSettingsList
              orgId={orgSettings.orgId}
              defaultDmSettings={orgSettings.defaultDmSettings}
              settings={userDmSettings?.settings ?? {}}
            />
          </SettingsSection>

          {orgSettings.githubTeams.length > 0 ? (
            <SettingsSection title="My DM settings - github teams">
              <TeamSilenceList
                orgId={orgSettings.orgId}
                teams={orgSettings.githubTeams}
                silentTeamIds={userDmSettings?.silentTeamIds ?? []}
              />
            </SettingsSection>
          ) : null}
        </Columns>
      )}
    </ResourceView>
  );
}

interface OrgSettingsContentProps {
  orgSettings: OrgSettings;
  dmSettings: DmSettingsResource;
  personalTokensPolicy: PersonalTokensPolicyResource;
  mergeByPolicy: MergeByPolicyResource;
  accountOptions: OrgAccountOptionsProps;
  onForceSync: () => Promise<void>;
  onSetAllowPersonalTokens: (allow: boolean) => Promise<void>;
  onSetMyMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
  onSetOrgMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

function OrgSettingsContent({
  orgSettings,
  dmSettings,
  personalTokensPolicy,
  mergeByPolicy,
  accountOptions,
  onForceSync,
  onSetAllowPersonalTokens,
  onSetMyMergeBy,
  onSetOrgMergeBy,
}: OrgSettingsContentProps): ReactNode {
  return (
    <View className="gap-l">
      <Columns>
        <SettingsSection title="Code config">
          <Badge variant="solid.enabled">
            {orgSettings.hasCustomAccountConfig ? "custom" : "default"}
          </Badge>
          <Code className="self-start text-sm">
            {orgSettings.hasCustomAccountConfig
              ? `${configRepoUrl}/${orgSettings.login}.ts`
              : `${configRepoUrl}/defaultConfig.ts`}
          </Code>
          <Text className="text-sm text-muted">
            Labels, teams, review groups and pull request rules come from
            reviewflow&apos;s code. The options below do not: they are stored
            for the organization and edited here by its owners.
          </Text>
          <ActionButton
            expectedDurationMs={10_000}
            text="Force sync"
            size="sm"
            errorToMessage={errorToMessage}
            onPress={onForceSync}
          />
        </SettingsSection>

        <SettingsSection title="Slack connection">
          <SlackConnectionCard
            orgId={orgSettings.orgId}
            orgLogin={orgSettings.login}
            slack={orgSettings.slack}
          />
        </SettingsSection>

        <SettingsSection title="Your teams">
          <Text className="font-body text-muted">
            {orgSettings.configTeamNames.length > 0
              ? `Config teams: ${orgSettings.configTeamNames.join(", ")}`
              : "No config team"}
          </Text>
          <Text className="font-body text-muted">
            {orgSettings.githubTeams.length > 0
              ? `Github teams: ${orgSettings.githubTeams.map((team) => team.name).join(", ")}`
              : "No github team"}
          </Text>
        </SettingsSection>

        <ResourceView
          resource={personalTokensPolicy}
          loading={<SkeletonBlock />}
        >
          {(policy) =>
            policy ? (
              <PersonalTokensPolicySection
                orgLogin={orgSettings.login}
                policy={policy}
                onSetAllow={onSetAllowPersonalTokens}
              />
            ) : null
          }
        </ResourceView>
      </Columns>

      <AccountOptionsSections
        accountLogin={orgSettings.login}
        {...accountOptions}
      />

      <ResourceView resource={mergeByPolicy} loading={<SkeletonBlock />}>
        {(policy) =>
          policy ? (
            <OrgMergeBySections
              orgLogin={orgSettings.login}
              myMergeBy={orgSettings.mergeBy}
              policy={policy}
              onSetMyMergeBy={onSetMyMergeBy}
              onSetOrgMergeBy={onSetOrgMergeBy}
            />
          ) : null
        }
      </ResourceView>

      <DmSettingsSections orgSettings={orgSettings} dmSettings={dmSettings} />
    </View>
  );
}

interface OrgSettingsScreenProps {
  orgLogin: string;
  settings: ResourceResult<OrgSettings | undefined, QueryOrgSettingsParams>;
  dmSettings: DmSettingsResource;
  personalTokensPolicy: PersonalTokensPolicyResource;
  mergeByPolicy: MergeByPolicyResource;
  accountOptions: OrgAccountOptionsProps;
  onForceSync: () => Promise<void>;
  onSetAllowPersonalTokens: (allow: boolean) => Promise<void>;
  onSetMyMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
  onSetOrgMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

export function OrgSettingsScreen({
  orgLogin,
  settings,
  dmSettings,
  personalTokensPolicy,
  mergeByPolicy,
  accountOptions,
  onForceSync,
  onSetAllowPersonalTokens,
  onSetMyMergeBy,
  onSetOrgMergeBy,
}: OrgSettingsScreenProps): ReactNode {
  return (
    <Screen title="">
      <ResourceView
        resource={settings}
        loading={<SkeletonSections sections={4} />}
      >
        {(orgSettings) =>
          orgSettings ? (
            <OrgSettingsContent
              orgSettings={orgSettings}
              dmSettings={dmSettings}
              personalTokensPolicy={personalTokensPolicy}
              mergeByPolicy={mergeByPolicy}
              accountOptions={accountOptions}
              onForceSync={onForceSync}
              onSetAllowPersonalTokens={onSetAllowPersonalTokens}
              onSetMyMergeBy={onSetMyMergeBy}
              onSetOrgMergeBy={onSetOrgMergeBy}
            />
          ) : (
            <InfoMessage>
              {`Reviewflow has no settings for ${orgLogin} yet.`}
            </InfoMessage>
          )
        }
      </ResourceView>
    </Screen>
  );
}
