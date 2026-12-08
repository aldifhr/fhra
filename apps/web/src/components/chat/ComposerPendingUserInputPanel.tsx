import type { PendingUserInput } from "../../session-logic";
import type { PendingUserInputDraftAnswer } from "../../pendingUserInput";
import { useTranslation } from "~/i18n";
import { UserInputQuestionForm } from "./UserInputQuestionForm";

interface PendingUserInputPanelProps {
  pendingUserInputs: PendingUserInput[];
  submissionVersion: number;
  isResponding: boolean;
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  onToggleOption: (questionId: string, optionLabel: string) => PendingUserInputDraftAnswer | null;
  onAdvance: (
    answerOverrides?: Record<string, PendingUserInputDraftAnswer>,
    options?: { allowSubmit?: boolean },
  ) => void | boolean;
  onPrevious: () => void;
  onCancel: () => void;
  onHide: () => void;
}

// Keep pending-input choices neutral so they read like Codex list controls instead of accent buttons.
export function ComposerPendingUserInputPanel({
  pendingUserInputs,
  submissionVersion,
  isResponding,
  answers,
  questionIndex,
  onToggleOption,
  onAdvance,
  onPrevious,
  onCancel,
  onHide,
}: PendingUserInputPanelProps) {
  const { t } = useTranslation();
  if (pendingUserInputs.length === 0) return null;
  const activePrompt = pendingUserInputs[0];
  if (!activePrompt) return null;

  return (
    <>
      {pendingUserInputs.length > 1 ? (
        <div className="px-2.5 pb-1 text-ui-xs text-[var(--color-text-foreground-tertiary)]">
          {t("chat:composerPendingUserInputPanel_requestProgress", {
            value0: 1,
            value1: pendingUserInputs.length,
          })}
        </div>
      ) : null}
      <UserInputQuestionForm
        key={`${activePrompt.requestId}:${activePrompt.lifecycleGeneration ?? "legacy"}`}
        questions={activePrompt.questions}
        submissionVersion={submissionVersion}
        isResponding={isResponding}
        answers={answers}
        questionIndex={questionIndex}
        onToggleOption={onToggleOption}
        onAdvance={onAdvance}
        onPrevious={onPrevious}
        onCancel={onCancel}
        onHide={onHide}
      />
    </>
  );
}
