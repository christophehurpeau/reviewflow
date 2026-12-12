import type { AuthSessionSummary } from "@reviewflow/modules";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SkeletonList } from "#/components/skeleton.tsx";
import { AuthSessionsList } from "./AuthSessionsList.tsx";

interface AuthSessionsScreenProps {
  sessions: ResourceResult<AuthSessionSummary[], Record<string, never>>;
  onBack: () => void;
  onRevoke: (sessionId: string) => Promise<void>;
  onRevokeOthers: () => Promise<void>;
}

export function AuthSessionsScreen({
  sessions,
  onBack,
  onRevoke,
  onRevokeOthers,
}: AuthSessionsScreenProps): ReactNode {
  return (
    <Screen title="Sessions" backLabel="Back to settings" onBack={onBack}>
      <ResourceView resource={sessions} loading={<SkeletonList rows={3} />}>
        {(sessionList) => (
          <AuthSessionsList
            sessions={sessionList}
            onRevoke={onRevoke}
            onRevokeOthers={onRevokeOthers}
          />
        )}
      </ResourceView>
    </Screen>
  );
}
