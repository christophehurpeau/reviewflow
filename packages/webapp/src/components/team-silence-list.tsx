import type { OrgTeamSummary } from "@reviewflow/modules";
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
  teams: OrgTeamSummary[];
  silentTeamIds: number[];
  onSetSilenced: (teamId: number, silenced: boolean) => void;
}

function TeamSilenceRows({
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
        const labelId = `team-${team.id}`;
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
  teams: OrgTeamSummary[];
  silentTeamIds: number[];
}

export function TeamSilenceList({
  orgId,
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
          teams={teams}
          silentTeamIds={silentTeamIds}
          onSetSilenced={(teamId, silenced) => {
            setTeamSilenced({ orgId, teamId, silenced }).catch(console.error);
          }}
        />
      </ListHoldScope>
    </View>
  );
}
