import type { OrgSummary } from "@reviewflow/modules";
import {
  Avatar,
  ExternalLinkButton,
  HeldListItem,
  Icon,
  InfoMessage,
  ListHoldScope,
  PressableListItem,
  Text,
  View,
  useHeldList,
} from "alouette";
import { KeyRegularIcon } from "alouette-icons/phosphor-icons/Key";
import { MonitorRegularIcon } from "alouette-icons/phosphor-icons/Monitor";
import { ShieldCheckRegularIcon } from "alouette-icons/phosphor-icons/ShieldCheck";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ListSection } from "#/components/list-section.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SkeletonList } from "#/components/skeleton.tsx";
import { reviewflowName } from "#/reviewflowName.ts";

const installUrl = `https://github.com/apps/${reviewflowName}/installations/new`;

interface OrgRowsProps {
  orgs: OrgSummary[];
  onSelectOrg: (org: OrgSummary) => void;
}

function OrgRows({ orgs, onSelectOrg }: OrgRowsProps): ReactNode {
  const entries = useHeldList({
    items: orgs,
    keyOf: (org) => String(org._id),
  });

  return (
    <View className="gap-xs">
      {entries.map((entry) => (
        <HeldListItem key={entry.key} entry={entry}>
          <PressableListItem
            onPress={() => {
              onSelectOrg(entry.item);
            }}
          >
            <View className="flex-row items-center gap-m">
              <Avatar name={entry.item.login} size="sm" />
              <Text className="font-body-bold">{entry.item.login}</Text>
            </View>
          </PressableListItem>
        </HeldListItem>
      ))}
    </View>
  );
}

interface SettingsHomeScreenProps {
  userLogin: string;
  orgs: ResourceResult<OrgSummary[], Record<string, never>>;
  onSelectUser: () => void;
  onSelectOrg: (org: OrgSummary) => void;
  onSelectApiTokens: () => void;
  onSelectSessions: () => void;
  /** hides the entry only: the server refuses everyone else */
  isAdmin: boolean;
  onSelectAdmin: () => void;
}

export function SettingsHomeScreen({
  userLogin,
  orgs,
  onSelectUser,
  onSelectOrg,
  onSelectApiTokens,
  onSelectSessions,
  isAdmin,
  onSelectAdmin,
}: SettingsHomeScreenProps): ReactNode {
  return (
    <Screen title="Settings">
      {/* the whole column, not the organizations alone: a new one pushes the rows under it */}
      <ListHoldScope>
        <View className="gap-l">
          <ListSection title="Your account">
            <View className="gap-xs">
              <PressableListItem onPress={onSelectUser}>
                <View className="flex-row items-center gap-m">
                  <Avatar name={userLogin} size="sm" />
                  <Text className="font-body-bold">{userLogin}</Text>
                </View>
              </PressableListItem>
              <PressableListItem onPress={onSelectSessions}>
                <View className="flex-row items-center gap-m">
                  <Icon
                    icon={<MonitorRegularIcon />}
                    size={20}
                    className="text-muted"
                  />
                  <Text className="font-body-bold">Sessions</Text>
                </View>
              </PressableListItem>
            </View>
          </ListSection>

          <ListSection title="Your organizations">
            <ResourceView resource={orgs} loading={<SkeletonList rows={2} />}>
              {(orgList) =>
                orgList.length === 0 ? (
                  <View className="gap-m md:max-w-[560px]">
                    <InfoMessage>
                      No organization yet. Install reviewflow on a github
                      organization to get started.
                    </InfoMessage>
                    <View className="flex-row">
                      <ExternalLinkButton
                        href={installUrl}
                        text={`Install ${reviewflowName}`}
                      />
                    </View>
                  </View>
                ) : (
                  <OrgRows orgs={orgList} onSelectOrg={onSelectOrg} />
                )
              }
            </ResourceView>
          </ListSection>

          <ListSection title="Developer">
            <PressableListItem onPress={onSelectApiTokens}>
              <View className="flex-row items-center gap-m">
                <Icon
                  icon={<KeyRegularIcon />}
                  size={20}
                  className="text-muted"
                />
                <Text className="font-body-bold">API tokens</Text>
              </View>
            </PressableListItem>
          </ListSection>

          {isAdmin ? (
            <ListSection title="Administration">
              <PressableListItem onPress={onSelectAdmin}>
                <View className="flex-row items-center gap-m">
                  <Icon
                    icon={<ShieldCheckRegularIcon />}
                    size={20}
                    className="text-muted"
                  />
                  <Text className="font-body-bold">Paid features</Text>
                </View>
              </PressableListItem>
            </ListSection>
          ) : null}
        </View>
      </ListHoldScope>
    </Screen>
  );
}
