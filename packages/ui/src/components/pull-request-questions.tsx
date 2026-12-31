import type { PullRequestQuestion, PullRequestRef } from "@reviewflow/sdk";
import { formatRelativeDate, questionLocation } from "@reviewflow/sdk";
import {
  ActionButton,
  Badge,
  Button,
  Code,
  DecisionBar,
  Modal,
  Text,
  View,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { useDraftText } from "../services/PullRequestDraftsProvider.tsx";
import { errorToMessage } from "../services/errorToMessage.ts";
import type { AskAgentProps } from "../slots.tsx";
import { usePullRequestSlots } from "../slots.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { PullRequestMarkdownInput } from "./pull-request-markdown-input.tsx";

interface QuestionWaitingProps {
  pullRequest: PullRequestRef;
  question: PullRequestQuestion;
}

function QuestionWaiting(props: QuestionWaitingProps): ReactNode {
  const { renderQuestionWaiting } = usePullRequestSlots();
  if (renderQuestionWaiting !== undefined) return renderQuestionWaiting(props);
  return (
    <Text className="text-sm text-muted">Waiting for the agent's answer</Text>
  );
}

export interface QuestionCardProps extends QuestionWaitingProps {
  /** names the lines asked about, where the card does not sit on them */
  showLocation?: boolean;
}

/** A question and its answer, folded on demand once answered. */
export function QuestionCard({
  pullRequest,
  question,
  showLocation = false,
}: QuestionCardProps): ReactNode {
  const [open, setOpen] = useState(true);
  const { anchor, answer, askedAt, head, text } = question;
  return (
    <View className="min-w-0 gap-sm">
      <View className="flex-row flex-wrap items-center gap-xs">
        <Badge accent="info" size="sm">
          Agent
        </Badge>
        {showLocation && anchor !== null ? (
          <Code className="text-xs">
            {`${questionLocation(anchor)} @ ${head.slice(0, 7)}`}
          </Code>
        ) : null}
        <Text className="text-sm text-muted">
          {`asked ${formatRelativeDate(askedAt)}, not on GitHub`}
        </Text>
        {answer === null ? null : (
          <Button
            size="sm"
            accent="neutral"
            variant="soft"
            text={open ? "Hide" : "Show"}
            onPress={() => {
              setOpen(!open);
            }}
          />
        )}
      </View>
      {open ? (
        <>
          <MarkdownText github text={text} />
          {answer === null ? (
            <QuestionWaiting pullRequest={pullRequest} question={question} />
          ) : (
            <View className="gap-xxs">
              <Text className="font-body-bold text-sm">Answer</Text>
              <MarkdownText github text={answer.text} />
            </View>
          )}
        </>
      ) : null}
    </View>
  );
}

export interface QuestionDraft {
  text: string;
  setText: (text: string) => void;
  /** why it cannot be asked yet; null when it can */
  disabledReason: string | null;
  /** Rejects with the source's refusal, the text then kept. */
  ask: () => Promise<void>;
}

/**
 * The question being written on the pull request as a whole, for a host with a
 * field of its own inside the screen's slots: it is the screen's draft, so the
 * dialog and that field show the same text.
 */
export const useQuestionDraft = ({
  shas,
  ask,
}: Pick<AskAgentProps, "ask" | "shas">): QuestionDraft => {
  const { text, setText, discard } = useDraftText("question");
  return {
    text,
    setText,
    disabledReason: text.trim() === "" ? "Write a question first" : null,
    ask: async () => {
      await ask({ head: shas.head, base: shas.base, anchor: null, text });
      discard(text);
    },
  };
};

function AskButton(props: Pick<AskAgentProps, "ask" | "shas">): ReactNode {
  const draft = useQuestionDraft(props);
  return (
    <ActionButton
      expectedDurationMs={1000}
      text="Ask"
      disabledReason={draft.disabledReason}
      errorMessageVariant="flat"
      errorToMessage={errorToMessage}
      onPress={draft.ask}
    />
  );
}

function QuestionsAndField({
  pullRequest,
  questions,
  error,
}: Pick<AskAgentProps, "error" | "pullRequest" | "questions">): ReactNode {
  const draft = useDraftText("question");
  return (
    <View className="gap-l">
      {error === null ? null : (
        <WarningMessage variant="flat">{error}</WarningMessage>
      )}
      {questions.map((question) => (
        <QuestionCard
          key={question.id}
          showLocation
          pullRequest={pullRequest}
          question={question}
        />
      ))}
      <View className="gap-xs">
        <Text className="text-sm text-muted">
          On the pull request as a whole. To ask about some lines, select them
          in the diff.
        </Text>
        <PullRequestMarkdownInput
          aria-label="Question"
          value={draft.text}
          onChange={draft.setText}
        />
      </View>
    </View>
  );
}

/** The dialog stays open once asked: the answer comes there. */
function AskAgentDialogButton({
  shas,
  ask,
  ...props
}: AskAgentProps): ReactNode {
  const [open, setOpen] = useState(false);
  const close = (): void => {
    setOpen(false);
  };
  return (
    <>
      <Button
        size="sm"
        accent="neutral"
        text={
          props.questions.length === 0
            ? "Ask the agent"
            : `Ask the agent (${String(props.questions.length)})`
        }
        onPress={() => {
          setOpen(true);
        }}
      />
      <Modal
        visible={open}
        title="Ask the agent"
        size="lg"
        footer={
          <DecisionBar
            dismissText="Close"
            primary={<AskButton shas={shas} ask={ask} />}
            onDismiss={close}
          />
        }
        onClose={close}
      >
        <QuestionsAndField {...props} />
      </Modal>
    </>
  );
}

/** The host's own way to the questions when it has one, else a dialog. */
export function AskAgentButton(props: AskAgentProps): ReactNode {
  const { renderAskAgentButton } = usePullRequestSlots();
  if (renderAskAgentButton !== undefined) return renderAskAgentButton(props);
  return <AskAgentDialogButton {...props} />;
}
