import type { OrgSummary } from "@reviewflow/modules";
import type { SVGIconElement } from "alouette";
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
import { SlidersHorizontalRegularIcon } from "alouette-icons/phosphor-icons/SlidersHorizontal";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ListSection } from "#/components/list-section.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SkeletonList } from "#/components/skeleton.tsx";
import { installUrl } from "#/githubInstallation.ts";
import { reviewflowName } from "#/reviewflowName.ts";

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

interface IconRowProps {
  icon: SVGIconElement;
  label: string;
  onPress: () => void;
}

function IconRow({ icon, label, onPress }: IconRowProps): ReactNode {
  return (
    <PressableListItem onPress={onPress}>
      <View className="flex-row items-center gap-m">
        <Icon icon={icon} size={20} className="text-muted" />
        <Text className="font-body-bold">{label}</Text>
      </View>
    </PressableListItem>
  );
}

interface SettingsHomeScreenProps {
  userLogin: string;
  orgs: ResourceResult<OrgSummary[], Record<string, never>>;
  onSelectPreferences: () => void;
  onSelectSessions: () => void;
  onSelectApiTokens: () => void;
  onSelectUser: () => void;
  onSelectOrg: (org: OrgSummary) => void;
  /** hides the entry only: the server refuses everyone else */
  isAdmin: boolean;
  onSelectAdmin: () => void;
}

/**
 * "You" holds what follows the person into every account; "Accounts" lists
 * where reviewflow is installed, the personal account among the orgs.
 */
export function SettingsHomeScreen({
  userLogin,
  orgs,
  onSelectPreferences,
  onSelectSessions,
  onSelectApiTokens,
  onSelectUser,
  onSelectOrg,
  isAdmin,
  onSelectAdmin,
}: SettingsHomeScreenProps): ReactNode {
  return (
    <Screen title="Settings">
      {/* the whole column, not the organizations alone: a new one pushes the rows under it */}
      <ListHoldScope>
        <View className="gap-l">
          <ListSection title="You">
            <View className="gap-xs">
              <IconRow
                icon={<SlidersHorizontalRegularIcon />}
                label="Preferences"
                onPress={onSelectPreferences}
              />
              <IconRow
                icon={<MonitorRegularIcon />}
                label="Sessions"
                onPress={onSelectSessions}
              />
              <IconRow
                icon={<KeyRegularIcon />}
                label="API tokens"
                onPress={onSelectApiTokens}
              />
            </View>
          </ListSection>

          <ListSection title="Accounts">
            <View className="gap-xs">
              <PressableListItem onPress={onSelectUser}>
                <View className="flex-row items-center gap-m">
                  <Avatar name={userLogin} size="sm" />
                  <Text className="font-body-bold">{userLogin}</Text>
                </View>
              </PressableListItem>
              <ResourceView resource={orgs} loading={<SkeletonList rows={2} />}>
                {(orgList) =>
                  orgList.length === 0 ? (
                    <View className="gap-m pt-sm md:max-w-[560px]">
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
                    <View className="gap-m">
                      <OrgRows orgs={orgList} onSelectOrg={onSelectOrg} />
                      <View className="flex-row">
                        <ExternalLinkButton
                          accent="neutral"
                          href={installUrl}
                          text="Install on another account"
                        />
                      </View>
                    </View>
                  )
                }
              </ResourceView>
            </View>
          </ListSection>

          {isAdmin ? (
            <ListSection title="Administration">
              <IconRow
                icon={<ShieldCheckRegularIcon />}
                label="Paid features"
                onPress={onSelectAdmin}
              />
            </ListSection>
          ) : null}
        </View>
      </ListHoldScope>
    </Screen>
  );
}
