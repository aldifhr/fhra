import type { UserInputQuestion } from "@fhra/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UserInputQuestionForm } from "./UserInputQuestionForm";

const arabicQuestion: UserInputQuestion = {
  id: "question-0",
  header: "اختيار",
  question: "أي خيار تفضّل؟",
  multiSelect: false,
  options: [
    { label: "الخيار الأول", description: "وصف قصير" },
    { label: "الخيار الثاني", description: "وصف آخر" },
  ],
};

function renderForm(question: UserInputQuestion) {
  return renderToStaticMarkup(
    <UserInputQuestionForm
      questions={[question]}
      submissionVersion={0}
      isResponding={false}
      answers={{}}
      questionIndex={0}
      onToggleOption={() => null}
      onAdvance={() => {}}
      onPrevious={() => {}}
    />,
  );
}

describe("UserInputQuestionForm hints", () => {
  const questions: UserInputQuestion[] = [
    {
      id: "scope",
      header: "Scope",
      question: "What should the plan target first?",
      options: [{ label: "Orchestration-first", description: "Focus on orchestration first" }],
    },
    {
      id: "compat",
      header: "Compat",
      question: "How strict should compatibility be?",
      options: [{ label: "Keep current envelope", description: "Preserve current wire format" }],
    },
  ];

  function renderMultiQuestion(
    answers: Record<string, { selectedOptionLabels?: string[]; customAnswer?: string }>,
    questionIndex: number,
  ) {
    return renderToStaticMarkup(
      <UserInputQuestionForm
        questions={questions}
        submissionVersion={0}
        isResponding={false}
        answers={answers}
        questionIndex={questionIndex}
        onToggleOption={() => null}
        onAdvance={() => {}}
        onPrevious={() => {}}
      />,
    );
  }

  it("offers submit once every question is answered, wherever the card is parked", () => {
    const markup = renderMultiQuestion(
      {
        scope: { selectedOptionLabels: ["Orchestration-first"] },
        compat: { selectedOptionLabels: ["Keep current envelope"] },
      },
      0,
    );

    expect(markup).toContain(">submit<");
    expect(markup).not.toContain("send answered");
  });

  it("offers next and the partial send shortcut while answers are missing", () => {
    const markup = renderMultiQuestion(
      { scope: { selectedOptionLabels: ["Orchestration-first"] } },
      1,
    );

    expect(markup).toContain(">next<");
    expect(markup).toContain("send answered");
    expect(markup).not.toContain(">submit<");
  });
});

describe("UserInputQuestionForm direction", () => {
  it("lets the question header and every option row resolve their own direction", () => {
    const markup = renderForm(arabicQuestion);

    expect(markup).toContain("أي خيار تفضّل؟");
    // One header row plus one row per option. Provider-authored labels and
    // descriptions must reach the browser's first-strong scan, so Arabic and
    // Hebrew questions read right-to-left without flipping the English UI chrome.
    expect(markup.match(/dir="auto"/g)).toHaveLength(3);
  });
});
