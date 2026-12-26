import type {
  MergeBy,
  OrgMergeByPolicy,
  OrgSettings,
  OrgSlackState,
  QueryMyDmSettingsParams,
  QueryOrgMergeByPolicyParams,
  QueryOrgSettingsParams,
  UserDmSettingsSummary,
  UserSummary,
} from "@reviewflow/modules";
import { InfoMessage, Text, View } from "alouette";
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
import { dmMessageLabels, feedMessageLabels } from "#/dm/dmMessageLabels.ts";
import { MyOrgMergeBySection } from "./MyOrgMergeBySection.tsx";

type DmSettingsResource = ResourceResult<
  UserDmSettingsSummary | undefined,
  QueryMyDmSettingsParams
>;

type MergeByPolicyResource = ResourceResult<
  OrgMergeByPolicy | undefined,
  QueryOrgMergeByPolicyParams
>;

type MeResource = ResourceResult<
  UserSummary | undefined,
  Record<string, never>
>;

/** a revoked sign-in only needs renewing: the messages still reach the member */
const canReceiveDirectMessages = (state: OrgSlackState): boolean =>
  state === "linked" || state === "token-revoked";

interface DirectMessagesSectionsProps {
  orgSettings: OrgSettings;
  dmSettings: DmSettingsResource;
}

function DirectMessagesSections({
  orgSettings,
  dmSettings,
}: DirectMessagesSectionsProps): ReactNode {
  if (!canReceiveDirectMessages(orgSettings.slack.state)) {
    return (
      <SettingsSection title="Direct messages">
        <Text className="font-body text-muted">
          Connect your Slack account to choose which direct messages you get.
        </Text>
      </SettingsSection>
    );
  }

  return (
    <ResourceView
      resource={dmSettings}
      loading={<SkeletonSections sections={1} />}
    >
      {(userDmSettings) => (
        <View className="gap-l">
          <SettingsSection title="Direct messages">
            <DmSettingsList
              orgId={orgSettings.orgId}
              target="slack"
              messageLabels={dmMessageLabels}
              defaultDmSettings={orgSettings.defaultDmSettings}
              settings={userDmSettings?.settings ?? {}}
            />
          </SettingsSection>

          {orgSettings.githubTeams.length > 0 ? (
            <SettingsSection title="Direct messages for your GitHub teams">
              <TeamSilenceList
                orgId={orgSettings.orgId}
                target="slack"
                teams={orgSettings.githubTeams}
                silentTeamIds={userDmSettings?.silentTeamIds ?? []}
              />
            </SettingsSection>
          ) : null}
        </View>
      )}
    </ResourceView>
  );
}

function FeedSections({
  orgSettings,
  dmSettings,
}: DirectMessagesSectionsProps): ReactNode {
  return (
    <ResourceView
      resource={dmSettings}
      loading={<SkeletonSections sections={1} />}
    >
      {(userDmSettings) => (
        <View className="gap-l">
          <SettingsSection title="Notifications">
            <DmSettingsList
              orgId={orgSettings.orgId}
              target="feed"
              messageLabels={feedMessageLabels}
              defaultDmSettings={orgSettings.defaultDmSettings}
              settings={userDmSettings?.feedSettings ?? {}}
            />
          </SettingsSection>

          {orgSettings.githubTeams.length > 0 ? (
            <SettingsSection title="Notifications for your GitHub teams">
              <TeamSilenceList
                orgId={orgSettings.orgId}
                target="feed"
                teams={orgSettings.githubTeams}
                silentTeamIds={userDmSettings?.feedSilentTeamIds ?? []}
              />
            </SettingsSection>
          ) : null}
        </View>
      )}
    </ResourceView>
  );
}

interface MyMergesProps {
  orgSettings: OrgSettings;
  mergeByPolicy: MergeByPolicyResource;
  me: MeResource;
  onSetMyMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

function MyMerges({
  orgSettings,
  mergeByPolicy,
  me,
  onSetMyMergeBy,
}: MyMergesProps): ReactNode {
  return (
    <ResourceView resource={mergeByPolicy} loading={<SkeletonBlock />}>
      {(policy) =>
        policy ? (
          <ResourceView resource={me} loading={<SkeletonBlock />}>
            {(user) => (
              <MyOrgMergeBySection
                orgLogin={orgSettings.login}
                myMergeBy={orgSettings.mergeBy}
                userMergeBy={user?.mergeBy}
                orgDefaultMergeBy={policy.mergeBy}
                onSetMyMergeBy={onSetMyMergeBy}
              />
            )}
          </ResourceView>
        ) : null
      }
    </ResourceView>
  );
}

interface OrgPreferencesScreenProps {
  orgLogin: string;
  settings: ResourceResult<OrgSettings | undefined, QueryOrgSettingsParams>;
  dmSettings: DmSettingsResource;
  mergeByPolicy: MergeByPolicyResource;
  me: MeResource;
  onSetMyMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

/** what a member chooses for themselves in an org: nothing here needs an owner */
export function OrgPreferencesScreen({
  orgLogin,
  settings,
  dmSettings,
  mergeByPolicy,
  me,
  onSetMyMergeBy,
}: OrgPreferencesScreenProps): ReactNode {
  return (
    <Screen title="">
      <ResourceView
        resource={settings}
        loading={<SkeletonSections sections={3} />}
      >
        {(orgSettings) =>
          orgSettings ? (
            <Columns>
              <SettingsSection title="Slack connection">
                <SlackConnectionCard
                  orgId={orgSettings.orgId}
                  orgLogin={orgSettings.login}
                  slack={orgSettings.slack}
                />
              </SettingsSection>
              <FeedSections orgSettings={orgSettings} dmSettings={dmSettings} />
              <DirectMessagesSections
                orgSettings={orgSettings}
                dmSettings={dmSettings}
              />
              <MyMerges
                orgSettings={orgSettings}
                mergeByPolicy={mergeByPolicy}
                me={me}
                onSetMyMergeBy={onSetMyMergeBy}
              />
            </Columns>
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
