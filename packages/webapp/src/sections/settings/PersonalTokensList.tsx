import type {
  CreatedPersonalToken,
  PersonalTokenSummary,
} from "@reviewflow/modules";
import { reauthenticationRequiredCode } from "@reviewflow/modules";
import {
  Button,
  ExternalLinkText,
  FormField,
  FormValidationError,
  HeldListItem,
  IconButton,
  InputText,
  ListHoldScope,
  Menu,
  MenuItem,
  Modal,
  QuestionAlertDialog,
  Separator,
  SimpleVForm,
  Text,
  View,
  WarningAlertDialog,
  useHeldList,
} from "alouette";
import { ArrowsClockwiseRegularIcon } from "alouette-icons/phosphor-icons/ArrowsClockwise";
import { DotsThreeRegularIcon } from "alouette-icons/phosphor-icons/DotsThree";
import { PlusRegularIcon } from "alouette-icons/phosphor-icons/Plus";
import { TrashRegularIcon } from "alouette-icons/phosphor-icons/Trash";
import { ResourcesServerError } from "liwi-resources-client";
import type { ReactNode } from "react";
import { useState } from "react";
import { NotEnabledMessage } from "#/components/not-enabled-message.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import { RevealedTokenModal } from "./RevealedTokenModal.tsx";

const maxNameLength = 100;

const apiNotEnabledReason = "The API is not enabled for any of your accounts.";

const apiDocUrl =
  "https://github.com/christophehurpeau/reviewflow/blob/main/docs/api.md";

const formatDate = (date: Date): string =>
  date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

const formatLastUse = ({
  lastUsedAt,
  lastUsedIp,
}: PersonalTokenSummary): string => {
  if (!lastUsedAt) return "never used";
  return lastUsedIp
    ? `last used ${formatDate(lastUsedAt)} from ${lastUsedIp}`
    : `last used ${formatDate(lastUsedAt)}`;
};

const isReauthenticationRequired = (error: unknown): boolean =>
  error instanceof ResourcesServerError &&
  error.code === reauthenticationRequiredCode;

const submitErrorToMessage = (error: unknown): string =>
  error instanceof FormValidationError
    ? "Please fix the errors above."
    : errorToMessage(error);

const validateName = (name: string): string | undefined => {
  if (!name.trim()) return "A name is required.";
  if (name.trim().length > maxNameLength) {
    return `${maxNameLength} characters at most.`;
  }
  return undefined;
};

interface CreateTokenValues {
  name: string;
}

interface CreateTokenModalProps {
  visible: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}

function CreateTokenModal({
  visible,
  onClose,
  onCreate,
}: CreateTokenModalProps): ReactNode {
  return (
    <Modal visible={visible} title="New personal token" onClose={onClose}>
      <SimpleVForm<CreateTokenValues>
        submitExpectedDurationMs={100}
        defaultValues={{ name: "" }}
        submitLabel="Create"
        submitErrorToMessage={submitErrorToMessage}
        render={({ control }) => (
          <FormField
            required
            control={control}
            name="name"
            label="Name"
            validate={validateName}
            render={({ field, labelId, describedBy, invalid, required }) => (
              <InputText
                ref={field.ref}
                value={field.value}
                placeholder="vigie on MacBook"
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                aria-required={required}
                invalid={invalid}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
        )}
        onSubmit={({ name }) => onCreate(name.trim())}
      />
    </Modal>
  );
}

interface PersonalTokenRowProps {
  token: PersonalTokenSummary;
  onRegenerate: () => void;
  onRevoke: () => void;
}

function PersonalTokenRow({
  token,
  onRegenerate,
  onRevoke,
}: PersonalTokenRowProps): ReactNode {
  const actionsLabel = `Actions for ${token.name}`;
  return (
    <View className="flex-row items-center gap-m">
      <View className="flex-1 gap-xs">
        <Text className="font-body-bold">{token.name}</Text>
        <Text className="text-sm text-muted">
          <Text className="font-mono">{`${token.prefix}…`}</Text>
          {` · created ${formatDate(token.createdAt)} · ${formatLastUse(token)}`}
        </Text>
      </View>
      <Menu
        label={actionsLabel}
        render={(triggerProps) => (
          <IconButton
            variant="soft"
            icon={<DotsThreeRegularIcon />}
            aria-label={actionsLabel}
            {...triggerProps}
          />
        )}
      >
        <MenuItem
          label="Regenerate"
          icon={<ArrowsClockwiseRegularIcon />}
          onPress={onRegenerate}
        />
        <MenuItem
          label="Revoke"
          accent="danger"
          icon={<TrashRegularIcon />}
          onPress={onRevoke}
        />
      </Menu>
    </View>
  );
}

interface PersonalTokenRowsProps {
  tokens: PersonalTokenSummary[];
  onRegenerate: (token: PersonalTokenSummary) => void;
  onRevoke: (token: PersonalTokenSummary) => void;
}

function PersonalTokenRows({
  tokens,
  onRegenerate,
  onRevoke,
}: PersonalTokenRowsProps): ReactNode {
  const entries = useHeldList({ items: tokens, keyOf: (token) => token._id });

  return (
    <View className="gap-m">
      {entries.map((entry, index) => (
        <HeldListItem key={entry.key} entry={entry} className="gap-m">
          {index > 0 && <Separator />}
          <PersonalTokenRow
            token={entry.item}
            onRegenerate={() => {
              onRegenerate(entry.item);
            }}
            onRevoke={() => {
              onRevoke(entry.item);
            }}
          />
        </HeldListItem>
      ))}
    </View>
  );
}

interface PendingAction {
  type: "regenerate" | "revoke";
  token: PersonalTokenSummary;
}

interface PersonalTokensListProps {
  tokens: PersonalTokenSummary[];
  /** false when none of the user's accounts has the API: creating a token is then pointless */
  isApiEnabled: boolean;
  onCreate: (name: string) => Promise<CreatedPersonalToken>;
  onRegenerate: (tokenId: string) => Promise<CreatedPersonalToken>;
  onRevoke: (tokenId: string) => Promise<void>;
  /** leaves the app for the github sign in, which comes back to this screen */
  onReauthenticate: () => void;
}

export function PersonalTokensList({
  tokens,
  isApiEnabled,
  onCreate,
  onRegenerate,
  onRevoke,
  onReauthenticate,
}: PersonalTokensListProps): ReactNode {
  const [isCreating, setIsCreating] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>();
  const [revealedToken, setRevealedToken] = useState<string>();
  const [needsReauthentication, setNeedsReauthentication] = useState(false);

  const mintToken = async (
    mint: () => Promise<CreatedPersonalToken>,
    close: () => void,
  ): Promise<void> => {
    try {
      const created = await mint();
      close();
      setRevealedToken(created.token);
    } catch (error: unknown) {
      if (!isReauthenticationRequired(error)) throw error;
      close();
      setNeedsReauthentication(true);
    }
  };

  const closePendingAction = (): void => {
    setPendingAction(undefined);
  };

  return (
    <View className="gap-l">
      <View className="gap-m">
        <Text className="text-sm text-muted">
          Read-only access for tools like vigie. A token reads what you can
          read: your account, and the organizations you belong to that allow
          personal tokens.
        </Text>
        <View className="flex-row">
          <ExternalLinkText href={apiDocUrl} text="API documentation" />
        </View>
        {isApiEnabled ? null : (
          <NotEnabledMessage>{apiNotEnabledReason}</NotEnabledMessage>
        )}
        <View className="flex-row">
          <Button
            text="New token"
            icon={<PlusRegularIcon />}
            disabledReason={isApiEnabled ? null : apiNotEnabledReason}
            onPress={() => {
              setIsCreating(true);
            }}
          />
        </View>
      </View>
      {tokens.length === 0 ? (
        <Text className="text-sm">No token yet.</Text>
      ) : (
        <ListHoldScope>
          <PersonalTokenRows
            tokens={tokens}
            onRegenerate={(token) => {
              setPendingAction({ type: "regenerate", token });
            }}
            onRevoke={(token) => {
              setPendingAction({ type: "revoke", token });
            }}
          />
        </ListHoldScope>
      )}

      <CreateTokenModal
        visible={isCreating}
        onClose={() => {
          setIsCreating(false);
        }}
        onCreate={(name) =>
          mintToken(
            () => onCreate(name),
            () => {
              setIsCreating(false);
            },
          )
        }
      />
      <WarningAlertDialog
        expectedDurationMs={100}
        primaryAction="cancel"
        visible={pendingAction?.type === "regenerate"}
        title="Regenerate token"
        confirmText="Regenerate"
        errorToMessage={errorToMessage}
        onCancel={closePendingAction}
        onConfirm={async () => {
          if (!pendingAction) return;
          const tokenId = pendingAction.token._id;
          await mintToken(() => onRegenerate(tokenId), closePendingAction);
        }}
      >
        {`"${pendingAction?.token.name}" stops working immediately and is replaced by a new token.`}
      </WarningAlertDialog>
      <WarningAlertDialog
        expectedDurationMs={100}
        primaryAction="cancel"
        visible={pendingAction?.type === "revoke"}
        title="Revoke token"
        confirmText="Revoke"
        errorToMessage={errorToMessage}
        onCancel={closePendingAction}
        onConfirm={async () => {
          if (!pendingAction) return;
          await onRevoke(pendingAction.token._id);
          closePendingAction();
        }}
      >
        {`"${pendingAction?.token.name}" stops working immediately.`}
      </WarningAlertDialog>
      <QuestionAlertDialog
        accent="brand"
        expectedDurationMs={1000}
        visible={needsReauthentication}
        title="Sign in again"
        confirmText="Sign in with GitHub"
        onCancel={() => {
          setNeedsReauthentication(false);
        }}
        onConfirm={onReauthenticate}
      >
        A token never expires: creating one needs a GitHub sign in from the last
        few minutes.
      </QuestionAlertDialog>
      <RevealedTokenModal
        token={revealedToken}
        onClose={() => {
          setRevealedToken(undefined);
        }}
      />
    </View>
  );
}
