import type {
  MergeBy,
  OrgMergeByPolicy,
  OrgPersonalTokensPolicy,
  OrgSettings,
  QueryOrgMergeByPolicyParams,
  QueryOrgPersonalTokensPolicyParams,
  QueryOrgSettingsParams,
} from "@reviewflow/modules";
import { ActionButton, Badge, Code, InfoMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { Columns } from "#/components/columns.tsx";
import { MergeBySection } from "#/components/merge-by-section.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SettingsSection } from "#/components/settings-section.tsx";
import { SkeletonBlock, SkeletonSections } from "#/components/skeleton.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import { reviewflowName } from "#/reviewflowName.ts";
import type { AccountOptionsSectionsProps } from "#/sections/account-options/AccountOptionsSections.tsx";
import {
  LoadedAccountOptionsSection,
  LoadedRepositorySyncSection,
} from "#/sections/account-options/AccountOptionsSections.tsx";
import { PersonalTokensPolicySection } from "./PersonalTokensPolicySection.tsx";

const configRepoUrl =
  "https://github.com/christophehurpeau/reviewflow/blob/main/packages/core/src/accountConfigs";

/** everything but the login, which the screen has */
export type OrgAccountOptionsProps = Omit<
  AccountOptionsSectionsProps,
  "accountLogin"
>;

type PersonalTokensPolicyResource = ResourceResult<
  OrgPersonalTokensPolicy | undefined,
  QueryOrgPersonalTokensPolicyParams
>;

type MergeByPolicyResource = ResourceResult<
  OrgMergeByPolicy | undefined,
  QueryOrgMergeByPolicyParams
>;

interface CodeConfigSectionProps {
  orgSettings: OrgSettings;
  onForceSync: () => Promise<void>;
}

function CodeConfigSection({
  orgSettings,
  onForceSync,
}: CodeConfigSectionProps): ReactNode {
  return (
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
        reviewflow&apos;s code. The options do not: they are stored for the
        organization.
      </Text>
      <Text className="font-body text-muted">
        {orgSettings.configTeamNames.length > 0
          ? `Your config teams: ${orgSettings.configTeamNames.join(", ")}`
          : "You are in no config team"}
      </Text>
      <Text className="font-body text-muted">
        {orgSettings.githubTeams.length > 0
          ? `Your GitHub teams: ${orgSettings.githubTeams.map((team) => team.name).join(", ")}`
          : "You are in no GitHub team"}
      </Text>
      <ActionButton
        expectedDurationMs={10_000}
        text="Force sync"
        size="sm"
        errorToMessage={errorToMessage}
        onPress={onForceSync}
      />
    </SettingsSection>
  );
}

interface OwnersOnlyNoticeProps {
  orgLogin: string;
  mergeByPolicy: MergeByPolicyResource;
}

/** said once for the screen: every control an owner alone can use is disabled */
function OwnersOnlyNotice({
  orgLogin,
  mergeByPolicy,
}: OwnersOnlyNoticeProps): ReactNode {
  if (!mergeByPolicy.fetched) return null;
  if (mergeByPolicy.data?.viewerIsOwner !== false) return null;
  return (
    <InfoMessage>
      {`Only the owners of ${orgLogin} can change its configuration: you can read it.`}
    </InfoMessage>
  );
}

interface OrgConfigurationContentProps {
  orgSettings: OrgSettings;
  personalTokensPolicy: PersonalTokensPolicyResource;
  mergeByPolicy: MergeByPolicyResource;
  accountOptions: OrgAccountOptionsProps;
  onForceSync: () => Promise<void>;
  onSetAllowPersonalTokens: (allow: boolean) => Promise<void>;
  onSetOrgMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

function OrgConfigurationContent({
  orgSettings,
  personalTokensPolicy,
  mergeByPolicy,
  accountOptions,
  onForceSync,
  onSetAllowPersonalTokens,
  onSetOrgMergeBy,
}: OrgConfigurationContentProps): ReactNode {
  const orgLogin = orgSettings.login;

  return (
    <View className="gap-l">
      <OwnersOnlyNotice orgLogin={orgLogin} mergeByPolicy={mergeByPolicy} />

      <Columns>
        <View className="gap-l">
          <LoadedAccountOptionsSection
            accountLogin={orgLogin}
            {...accountOptions}
          />
          <CodeConfigSection
            orgSettings={orgSettings}
            onForceSync={onForceSync}
          />
        </View>

        <View className="gap-l">
          <LoadedRepositorySyncSection
            accountLogin={orgLogin}
            {...accountOptions}
          />
          <ResourceView resource={mergeByPolicy} loading={<SkeletonBlock />}>
            {(policy) =>
              policy ? (
                <MergeBySection
                  title={`Default merges in ${orgLogin}`}
                  intro={`Who merges for the members of ${orgLogin} who chose nothing, neither in their preferences for ${orgLogin} nor in their preferences in Settings.`}
                  audience="members"
                  notChosen={{
                    label: "No default",
                    description: `${reviewflowName} merges in its own name for members who chose nothing.`,
                  }}
                  mergeBy={policy.mergeBy}
                  disabled={!policy.viewerIsOwner}
                  onSetMergeBy={onSetOrgMergeBy}
                />
              ) : null
            }
          </ResourceView>
          <ResourceView
            resource={personalTokensPolicy}
            loading={<SkeletonBlock />}
          >
            {(policy) =>
              policy ? (
                <PersonalTokensPolicySection
                  orgLogin={orgLogin}
                  policy={policy}
                  onSetAllow={onSetAllowPersonalTokens}
                />
              ) : null
            }
          </ResourceView>
        </View>
      </Columns>
    </View>
  );
}

interface OrgConfigurationScreenProps {
  orgLogin: string;
  settings: ResourceResult<OrgSettings | undefined, QueryOrgSettingsParams>;
  personalTokensPolicy: PersonalTokensPolicyResource;
  mergeByPolicy: MergeByPolicyResource;
  accountOptions: OrgAccountOptionsProps;
  onForceSync: () => Promise<void>;
  onSetAllowPersonalTokens: (allow: boolean) => Promise<void>;
  onSetOrgMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

/** how reviewflow behaves for everyone in an org: read by its members, changed by its owners */
export function OrgConfigurationScreen({
  orgLogin,
  settings,
  personalTokensPolicy,
  mergeByPolicy,
  accountOptions,
  onForceSync,
  onSetAllowPersonalTokens,
  onSetOrgMergeBy,
}: OrgConfigurationScreenProps): ReactNode {
  return (
    <Screen title="">
      <ResourceView
        resource={settings}
        loading={<SkeletonSections sections={4} />}
      >
        {(orgSettings) =>
          orgSettings ? (
            <OrgConfigurationContent
              orgSettings={orgSettings}
              personalTokensPolicy={personalTokensPolicy}
              mergeByPolicy={mergeByPolicy}
              accountOptions={accountOptions}
              onForceSync={onForceSync}
              onSetAllowPersonalTokens={onSetAllowPersonalTokens}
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
