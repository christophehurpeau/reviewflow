import type { AuthSessionSummary } from "@reviewflow/modules";
import {
  Badge,
  Button,
  ExternalLinkText,
  HeldListItem,
  Icon,
  IconButton,
  ListHoldScope,
  Text,
  View,
  WarningAlertDialog,
  useHeldList,
} from "alouette";
import { CodeRegularIcon } from "alouette-icons/phosphor-icons/Code";
import { MonitorRegularIcon } from "alouette-icons/phosphor-icons/Monitor";
import { SignOutRegularIcon } from "alouette-icons/phosphor-icons/SignOut";
import type { ReactNode } from "react";
import { useState } from "react";
import { errorToMessage } from "#/errorToMessage.ts";

const githubApplicationsUrl = "https://github.com/settings/applications";

const formatDate = (date: Date): string =>
  date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

const browsers: [pattern: RegExp, name: string][] = [
  [/Edg\//, "Edge"],
  [/Firefox\//, "Firefox"],
  [/Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
];

const systems: [pattern: RegExp, name: string][] = [
  [/iPhone|iPad/, "iOS"],
  [/Android/, "Android"],
  [/Mac OS X/, "macOS"],
  [/Windows/, "Windows"],
  [/Linux/, "Linux"],
];

const findName = (
  candidates: [RegExp, string][],
  userAgent: string,
): string | undefined =>
  candidates.find(([pattern]) => pattern.test(userAgent))?.[1];

export const describeSession = ({
  client,
  userAgent,
}: Pick<AuthSessionSummary, "client" | "userAgent">): string => {
  if (client === "editor") return "Editor extension";
  if (!userAgent) return "Unknown browser";
  const browser = findName(browsers, userAgent);
  const system = findName(systems, userAgent);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? userAgent;
};

interface AuthSessionRowProps {
  session: AuthSessionSummary;
  onRevoke: () => void;
}

function AuthSessionRow({ session, onRevoke }: AuthSessionRowProps): ReactNode {
  const label = describeSession(session);
  return (
    <View className="flex-row items-center gap-m">
      <Icon
        icon={
          session.client === "editor" ? (
            <CodeRegularIcon />
          ) : (
            <MonitorRegularIcon />
          )
        }
        size={20}
        className="text-muted"
      />
      <View className="flex-1 gap-xs">
        <View className="flex-row flex-wrap items-center gap-s">
          <Text className="font-body-bold">{label}</Text>
          {session.isCurrent ? (
            <Badge size="sm" accent="success">
              This session
            </Badge>
          ) : null}
        </View>
        <Text className="text-sm text-muted">
          {`signed in ${formatDate(session.createdAt)}`}
        </Text>
      </View>
      {session.isCurrent ? null : (
        <IconButton
          variant="soft"
          icon={<SignOutRegularIcon />}
          aria-label={`Sign out ${label}`}
          onPress={onRevoke}
        />
      )}
    </View>
  );
}

interface AuthSessionRowsProps {
  sessions: AuthSessionSummary[];
  onRevoke: (session: AuthSessionSummary) => void;
}

function AuthSessionRows({
  sessions,
  onRevoke,
}: AuthSessionRowsProps): ReactNode {
  const entries = useHeldList({
    items: sessions,
    keyOf: (session) => session._id,
  });

  return (
    <View className="gap-l">
      {entries.map((entry) => (
        <HeldListItem key={entry.key} entry={entry}>
          <AuthSessionRow
            session={entry.item}
            onRevoke={() => {
              onRevoke(entry.item);
            }}
          />
        </HeldListItem>
      ))}
    </View>
  );
}

type PendingRevocation =
  | { type: "one"; session: AuthSessionSummary }
  | { type: "others" };

interface AuthSessionsListProps {
  sessions: AuthSessionSummary[];
  onRevoke: (sessionId: string) => Promise<void>;
  onRevokeOthers: () => Promise<void>;
}

export function AuthSessionsList({
  sessions,
  onRevoke,
  onRevokeOthers,
}: AuthSessionsListProps): ReactNode {
  const [pending, setPending] = useState<PendingRevocation>();
  const hasOtherSessions = sessions.some((session) => !session.isCurrent);

  const closePending = (): void => {
    setPending(undefined);
  };

  return (
    <View className="gap-l">
      <View className="gap-m">
        <Text className="text-muted">
          Every browser and editor signed in to your account. Signing one out
          ends it at once, along with any copy of its session. The GitHub access
          it held is only revoked by signing out from it, or by revoking
          reviewflow on GitHub.
        </Text>
        <View className="flex-row">
          <ExternalLinkText
            href={githubApplicationsUrl}
            text="Authorized applications on GitHub"
          />
        </View>
        <View className="flex-row">
          <Button
            text="Sign out all other sessions"
            icon={<SignOutRegularIcon />}
            disabledReason={
              hasOtherSessions ? null : "This is your only session."
            }
            onPress={() => {
              setPending({ type: "others" });
            }}
          />
        </View>
      </View>
      <ListHoldScope>
        <AuthSessionRows
          sessions={sessions}
          onRevoke={(session) => {
            setPending({ type: "one", session });
          }}
        />
      </ListHoldScope>

      <WarningAlertDialog
        expectedDurationMs={100}
        primaryAction="cancel"
        visible={pending?.type === "one"}
        title="Sign out session"
        confirmText="Sign out"
        errorToMessage={errorToMessage}
        onCancel={closePending}
        onConfirm={async () => {
          if (pending?.type !== "one") return;
          await onRevoke(pending.session._id);
          closePending();
        }}
      >
        {pending?.type === "one"
          ? `${describeSession(pending.session)} is signed out immediately.`
          : null}
      </WarningAlertDialog>
      <WarningAlertDialog
        expectedDurationMs={100}
        primaryAction="cancel"
        visible={pending?.type === "others"}
        title="Sign out all other sessions"
        confirmText="Sign out"
        errorToMessage={errorToMessage}
        onCancel={closePending}
        onConfirm={async () => {
          await onRevokeOthers();
          closePending();
        }}
      >
        Every browser and editor but this one is signed out immediately.
      </WarningAlertDialog>
    </View>
  );
}
