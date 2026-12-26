import type { NotificationTarget, OrgTeamSummary } from "@reviewflow/modules";
import {
  ErrorMessage,
  HeldListItem,
  ListHoldScope,
  Paragraph,
  Switch,
  Text,
  View,
  useHeldList,
} from "alouette";
import type { ReactNode } from "react";
import { useOperation } from "react-liwi";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

interface TeamSilenceRowsProps {
  target: NotificationTarget;
  teams: OrgTeamSummary[];
  silentTeamIds: number[];
  onSetSilenced: (teamId: number, silenced: boolean) => void;
}

function TeamSilenceRows({
  target,
  teams,
  silentTeamIds,
  onSetSilenced,
}: TeamSilenceRowsProps): ReactNode {
  const entries = useHeldList({
    items: teams,
    keyOf: (team) => String(team.id),
  });

  return (
    <View className="gap-xs">
      {entries.map((entry) => {
        const team = entry.item;
        const labelId = `${target}-team-${team.id}`;
        return (
          <HeldListItem
            key={entry.key}
            entry={entry}
            className="flex-row items-center gap-m"
          >
            <Switch
              checked={!silentTeamIds.includes(team.id)}
              aria-labelledby={labelId}
              onValueChange={(value) => {
                onSetSilenced(team.id, !value);
              }}
            />
            <Text nativeID={labelId} className="flex-1 font-body">
              {team.name}
            </Text>
          </HeldListItem>
        );
      })}
    </View>
  );
}

interface TeamSilenceListProps {
  orgId: number;
  target: NotificationTarget;
  teams: OrgTeamSummary[];
  silentTeamIds: number[];
}

export function TeamSilenceList({
  orgId,
  target,
  teams,
  silentTeamIds,
}: TeamSilenceListProps): ReactNode {
  const { orgsService } = useReviewflowServices();
  const [setTeamSilenced, { error }] = useOperation(
    orgsService.operations.setTeamSilenced,
  );

  if (teams.length === 0) return null;

  return (
    <View className="gap-xs">
      {error ? <ErrorMessage>{error.message}</ErrorMessage> : null}
      <Paragraph className="font-body text-sm text-muted">
        Untick to disable notifications for teams you belong to.
      </Paragraph>
      <ListHoldScope>
        <TeamSilenceRows
          target={target}
          teams={teams}
          silentTeamIds={silentTeamIds}
          onSetSilenced={(teamId, silenced) => {
            setTeamSilenced({ orgId, target, teamId, silenced }).catch(
              console.error,
            );
          }}
        />
      </ListHoldScope>
    </View>
  );
}
