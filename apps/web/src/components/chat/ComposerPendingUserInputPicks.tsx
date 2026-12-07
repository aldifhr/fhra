// FILE: ComposerPendingUserInputPicks.tsx
// Purpose: Mirror the answers already chosen on a multi-question decision card as
//   chips above the composer, so a user parked on one question can see the picks made
//   elsewhere and jump back to any of them before submitting.
// Layer: Chat composer UI
// Exports: ComposerPendingUserInputPicks

import type { UserInputQuestion } from "@fhra/contracts";

import { useTranslation } from "~/i18n";
import { cn } from "~/lib/utils";
import {
  resolvePendingUserInputAnswer,
  type PendingUserInputDraftAnswer,
} from "../../pendingUserInput";

interface ComposerPendingUserInputPicksProps {
  questions: ReadonlyArray<UserInputQuestion>;
  answers: Record<string, PendingUserInputDraftAnswer>;
  /** Index of the question currently shown on the card; its chip reads as the active step. */
  activeQuestionIndex: number;
  isResponding: boolean;
  onSelectQuestion: (index: number) => void;
}

const PICK_CHIP_BASE_CLASS_NAME =
  "inline-flex min-w-0 max-w-56 items-center gap-1 rounded-full border py-px pe-2 ps-0.5 text-ui-sm font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50";
const PICK_CHIP_INACTIVE_CLASS_NAME =
  "border-[color:var(--color-border)] bg-[var(--composer-surface)] text-[var(--color-text-foreground)] hover:border-[color:var(--color-text-foreground-tertiary)]";
const PICK_CHIP_ACTIVE_CLASS_NAME =
  "border-[color:var(--color-text-foreground)] bg-[var(--color-text-foreground)] text-[var(--color-background-surface)]";
const PICK_CHIP_NUMBER_CLASS_NAME =
  "flex size-[18px] shrink-0 items-center justify-center rounded-full text-ui-sm font-medium tabular-nums";
const PICK_CHIP_NUMBER_ACTIVE_CLASS_NAME =
  "bg-[var(--color-background-surface)] text-[var(--color-text-foreground)]";
const PICK_CHIP_NUMBER_INACTIVE_CLASS_NAME =
  "border border-[color:var(--color-border)] text-muted-foreground";

export function ComposerPendingUserInputPicks({
  questions,
  answers,
  activeQuestionIndex,
  isResponding,
  onSelectQuestion,
}: ComposerPendingUserInputPicksProps) {
  const { t } = useTranslation();
  if (questions.length < 2) {
    return null;
  }
  const answered = questions.flatMap((question, index) => {
    const answer = resolvePendingUserInputAnswer(question, answers[question.id]);
    if (!answer) {
      return [];
    }
    return [
      {
        index,
        question,
        answer: Array.isArray(answer) ? answer.join(", ") : answer,
      },
    ];
  });
  if (answered.length === 0) {
    return null;
  }

  return (
    <div
      className="flex flex-wrap items-center gap-1.5 px-2 pb-1.5"
      role="group"
      aria-label={t("chat:composerPendingUserInputPanel_picksLabel")}
    >
      {answered.map(({ index, question, answer }) => {
        const isActive = index === activeQuestionIndex;
        return (
          <button
            key={question.id}
            type="button"
            disabled={isResponding}
            onClick={() => onSelectQuestion(index)}
            title={`${question.question}\n${answer}`}
            aria-label={t("chat:composerPendingUserInputPanel_jumpToQuestion", {
              value0: index + 1,
            })}
            aria-current={isActive ? "step" : undefined}
            className={cn(
              PICK_CHIP_BASE_CLASS_NAME,
              isActive ? PICK_CHIP_ACTIVE_CLASS_NAME : PICK_CHIP_INACTIVE_CLASS_NAME,
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                PICK_CHIP_NUMBER_CLASS_NAME,
                isActive
                  ? PICK_CHIP_NUMBER_ACTIVE_CLASS_NAME
                  : PICK_CHIP_NUMBER_INACTIVE_CLASS_NAME,
              )}
            >
              {index + 1}
            </span>
            <span className="min-w-0 truncate">{answer}</span>
          </button>
        );
      })}
    </div>
  );
}
