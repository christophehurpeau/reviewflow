import type {
  PullRequestQuestion,
  PullRequestQuestionRequest,
  PullRequestRef,
} from "@reviewflow/sdk";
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
import type { PullRequestShas } from "../dataSource.ts";
import { useDraftText } from "../services/PullRequestDraftsProvider.tsx";
import { errorToMessage } from "../services/errorToMessage.ts";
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

export interface PullRequestQuestionsButtonProps {
  pullRequest: PullRequestRef;
  /** the range a question on the whole pull request is asked on */
  shas: PullRequestShas;
  questions: readonly PullRequestQuestion[];
  /** why the questions could not be read */
  error: string | null;
  ask: (question: PullRequestQuestionRequest) => Promise<void>;
}

/**
 * Asks the agent about the pull request as a whole, and lists every question,
 * those on lines included: one asked on a range since left is on no line of
 * the diff any more. The dialog stays open once asked: the answer comes there.
 */
export function PullRequestQuestionsButton({
  pullRequest,
  shas,
  questions,
  error,
  ask,
}: PullRequestQuestionsButtonProps): ReactNode {
  const [open, setOpen] = useState(false);
  const draft = useDraftText("question");
  const close = (): void => {
    setOpen(false);
  };
  return (
    <>
      <Button
        size="sm"
        accent="neutral"
        text={
          questions.length === 0
            ? "Ask the agent"
            : `Ask the agent (${String(questions.length)})`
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
            primary={
              <ActionButton
                expectedDurationMs={1000}
                text="Ask"
                disabledReason={
                  draft.text.trim() === "" ? "Write a question first" : null
                }
                errorMessageVariant="flat"
                errorToMessage={errorToMessage}
                onPress={async () => {
                  const text = draft.text;
                  await ask({
                    head: shas.head,
                    base: shas.base,
                    anchor: null,
                    text,
                  });
                  draft.discard(text);
                }}
              />
            }
            onDismiss={close}
          />
        }
        onClose={close}
      >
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
              On the pull request as a whole. To ask about some lines, select
              them in the diff.
            </Text>
            <PullRequestMarkdownInput
              aria-label="Question"
              value={draft.text}
              onChange={draft.setText}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}
