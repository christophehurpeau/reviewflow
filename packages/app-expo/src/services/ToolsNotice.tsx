import type { ToolsStatusResponse } from "@reviewflow/sdk";
import { CopyableCodeBlock, errorToMessage } from "@reviewflow/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActionButton,
  Box,
  ExternalLinkButton,
  Icon,
  Text,
  View,
} from "alouette";
import { WarningRegularIcon } from "alouette-icons/phosphor-icons/Warning";
import type { ReactNode } from "react";
import { useState, useSyncExternalStore } from "react";
import { getJson } from "./api.ts";
import { desktopBridge } from "./desktopBridge.ts";
import type { System } from "./toolsStatus.ts";
import {
  areToolsReady,
  installUrls,
  isGitHubLoginRefused,
  systemOf,
} from "./toolsStatus.ts";

const toolsStatusKey = "tools-status";

interface ProblemProps {
  title: string;
  children: ReactNode;
}

function Problem({ title, children }: ProblemProps): ReactNode {
  return (
    <View className="gap-xs">
      <View className="flex-row items-center gap-xs">
        <Box accent="warning">
          <Icon
            icon={<WarningRegularIcon />}
            size={20}
            className="text-accent"
          />
        </Box>
        <Text
          role="heading"
          aria-level={2}
          className="min-w-0 flex-1 font-body-bold"
        >
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

function InstallLink({
  href,
  tool,
}: {
  href: string;
  tool: string;
}): ReactNode {
  return (
    <View className="flex-row">
      <ExternalLinkButton
        size="sm"
        accent="neutral"
        href={href}
        text={`Install ${tool}`}
      />
    </View>
  );
}

function LoginCommand({ lead }: { lead: string }): ReactNode {
  return (
    <>
      <Text className="text-sm text-muted">{lead}</Text>
      <CopyableCodeBlock variant="flat" size="sm" text="gh auth login" />
    </>
  );
}

interface ToolsNoticeCardProps {
  status: ToolsStatusResponse;
  system: System;
  onCheck: () => Promise<void>;
}

/** What is wrong with `gh` and `git`, and what fixes it. */
export function ToolsNoticeCard({
  status,
  system,
  onCheck,
}: ToolsNoticeCardProps): ReactNode {
  const urls = installUrls[system];
  return (
    <Box className="surface gap-m p-m">
      {status.gh === "missing" ? (
        <Problem title="GitHub CLI (gh) is not installed">
          <InstallLink href={urls.gh} tool="gh" />
          <LoginCommand lead="Once installed, log in from a terminal:" />
        </Problem>
      ) : null}
      {status.gh === "loggedOut" ? (
        <Problem title="gh is not logged in to GitHub">
          <LoginCommand lead="Run this in a terminal:" />
        </Problem>
      ) : null}
      {status.git === "missing" ? (
        <Problem title="git is not installed">
          <InstallLink href={urls.git} tool="git" />
        </Problem>
      ) : null}
      {status.detail === null ? null : (
        <Text className="font-mono text-xs text-muted">{status.detail}</Text>
      )}
      <View className="flex-row">
        <ActionButton
          expectedDurationMs={1000}
          size="sm"
          text="Check again"
          errorMessageVariant="flat"
          errorToMessage={errorToMessage}
          onPress={onCheck}
        />
      </View>
    </Box>
  );
}

/** Whether GitHub refused the login on a read the app still holds. */
const useGitHubLoginRefused = (): boolean => {
  const cache = useQueryClient().getQueryCache();
  return useSyncExternalStore(
    (listener) => cache.subscribe(listener),
    () => cache.getAll().some(({ state }) => isGitHubLoginRefused(state.error)),
  );
};

/**
 * Nothing while `gh` and `git` are ready and GitHub takes the login, nor from
 * a server without the route. Once fixed, what failed to load is read again.
 */
export function ToolsNotice({
  className,
}: {
  /** of the box around the card, rendered with it only */
  className?: string;
}): ReactNode {
  const client = useQueryClient();
  const tools = useQuery({
    queryKey: [toolsStatusKey],
    queryFn: () => getJson<ToolsStatusResponse>("/api/tools/status"),
  });
  const refused = useGitHubLoginRefused();
  // a read with nothing to show loses its error while read again
  const [checking, setChecking] = useState(false);

  if (tools.data === undefined) return null;
  if (areToolsReady(tools.data) && !refused && !checking) return null;
  // the probe only has `gh` print its token, revoked or not
  const status: ToolsStatusResponse =
    tools.data.gh === "ready" && (refused || checking)
      ? { ...tools.data, gh: "loggedOut" }
      : tools.data;

  return (
    <View className={className}>
      <ToolsNoticeCard
        status={status}
        system={systemOf(
          desktopBridge()?.platform,
          // absent on native
          // oxlint-disable-next-line node-js/no-unsupported-features/node-builtins -- this runs in a browser or react-native, never node
          (globalThis.navigator as { userAgent?: string } | undefined)
            ?.userAgent ?? "",
        )}
        onCheck={async () => {
          const { data } = await tools.refetch({ throwOnError: true });
          if (data === undefined || !areToolsReady(data)) return;
          setChecking(refused);
          try {
            // refused reads nothing shows would keep the card forever
            client.removeQueries({
              type: "inactive",
              predicate: ({ state }) => isGitHubLoginRefused(state.error),
            });
            await client.invalidateQueries({
              predicate: (query) => query.queryKey[0] !== toolsStatusKey,
            });
          } finally {
            setChecking(false);
          }
        }}
      />
    </View>
  );
}
