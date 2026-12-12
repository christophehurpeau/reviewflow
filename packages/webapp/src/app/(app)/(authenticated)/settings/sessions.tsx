import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { AuthSessionsScreen } from "#/sections/settings/AuthSessionsScreen.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function AuthSessionsPage(): ReactNode {
  const router = useRouter();
  const { authSessionsService } = useReviewflowServices();

  const sessions = useResource(
    authSessionsService.queries.queryMyAuthSessions,
    { subscribe: true },
    [],
  );

  return (
    <AuthSessionsScreen
      sessions={sessions}
      onBack={() => {
        router.navigate("/settings");
      }}
      onRevoke={(sessionId) =>
        authSessionsService.operations.revokeAuthSession({ sessionId })
      }
      onRevokeOthers={() =>
        authSessionsService.operations.revokeOtherAuthSessions({})
      }
    />
  );
}
