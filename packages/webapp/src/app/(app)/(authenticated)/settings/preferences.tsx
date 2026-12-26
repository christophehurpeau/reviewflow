import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { PreferencesScreen } from "#/sections/settings/PreferencesScreen.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function PreferencesPage(): ReactNode {
  const router = useRouter();
  const { usersService } = useReviewflowServices();
  const me = useResource(usersService.queries.queryMe, { subscribe: true }, []);

  return (
    <PreferencesScreen
      me={me}
      onBack={() => {
        router.navigate("/settings");
      }}
      onSetMergeBy={(mergeBy) =>
        usersService.operations.setMergeBy({ mergeBy })
      }
      onSetOpenPullRequestsIn={(openPullRequestsIn) =>
        usersService.operations.setOpenPullRequestsIn({ openPullRequestsIn })
      }
    />
  );
}
