import { describe, expect, it } from "vitest";

import {
  buildPartialPendingUserInputAnswers,
  buildPendingUserInputAnswers,
  derivePendingUserInputProgress,
  hasCompletePendingUserInputAnswers,
  nextUnansweredQuestionIndex,
  resolvePendingUserInputAnswer,
  setPendingUserInputCustomAnswer,
  splitRecommendedOptionLabel,
  togglePendingUserInputOptionSelection,
} from "./pendingUserInput";

describe("resolvePendingUserInputAnswer", () => {
  it("prefers a custom answer over a selected option", () => {
    expect(
      resolvePendingUserInputAnswer(
        {
          id: "compat",
          header: "Compat",
          question: "How strict should compatibility be?",
          options: [],
        },
        {
          selectedOptionLabels: ["Keep current envelope"],
          customAnswer: "Keep the existing envelope for one release",
        },
      ),
    ).toBe("Keep the existing envelope for one release");
  });

  it("clears the preset selection when a custom answer is entered", () => {
    expect(
      setPendingUserInputCustomAnswer(
        {
          selectedOptionLabels: ["Preserve existing tags"],
        },
        "doesn't matter",
      ),
    ).toEqual({
      customAnswer: "doesn't matter",
    });
  });

  it("returns all selected options for multi-select questions", () => {
    expect(
      resolvePendingUserInputAnswer(
        {
          id: "targets",
          header: "Targets",
          question: "Which outputs should we ship?",
          multiSelect: true,
          options: [],
        },
        {
          selectedOptionLabels: ["CLI", "Desktop"],
        },
      ),
    ).toEqual(["CLI", "Desktop"]);
  });
});

describe("togglePendingUserInputOptionSelection", () => {
  it("toggles options for multi-select questions", () => {
    const question = {
      id: "targets",
      header: "Targets",
      question: "Which outputs should we ship?",
      multiSelect: true,
      options: [],
    } as const;

    expect(
      togglePendingUserInputOptionSelection(question, { selectedOptionLabels: ["CLI"] }, "Desktop"),
    ).toEqual({
      customAnswer: "",
      selectedOptionLabels: ["CLI", "Desktop"],
    });

    expect(
      togglePendingUserInputOptionSelection(
        question,
        { selectedOptionLabels: ["CLI", "Desktop"] },
        "CLI",
      ),
    ).toEqual({
      customAnswer: "",
      selectedOptionLabels: ["Desktop"],
    });
  });
});

describe("buildPendingUserInputAnswers", () => {
  it("returns a canonical answer map for complete prompts", () => {
    expect(
      buildPendingUserInputAnswers(
        [
          {
            id: "scope",
            header: "Scope",
            question: "What should the plan target first?",
            options: [
              {
                label: "Orchestration-first",
                description: "Focus on orchestration first",
              },
            ],
          },
          {
            id: "compat",
            header: "Compat",
            question: "How strict should compatibility be?",
            options: [
              {
                label: "Keep current envelope",
                description: "Preserve current wire format",
              },
            ],
          },
        ],
        {
          scope: {
            selectedOptionLabels: ["Orchestration-first"],
          },
          compat: {
            customAnswer: "Keep the current envelope for one release window",
          },
        },
      ),
    ).toEqual({
      scope: "Orchestration-first",
      compat: "Keep the current envelope for one release window",
    });
  });

  it("returns null when any question is unanswered", () => {
    expect(
      buildPendingUserInputAnswers(
        [
          {
            id: "scope",
            header: "Scope",
            question: "What should the plan target first?",
            options: [
              {
                label: "Orchestration-first",
                description: "Focus on orchestration first",
              },
            ],
          },
        ],
        {},
      ),
    ).toBeNull();
  });
});

describe("buildPartialPendingUserInputAnswers", () => {
  const questions = [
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
    {
      id: "rollout",
      header: "Rollout",
      question: "How should this roll out?",
      options: [{ label: "Behind a flag", description: "Gate behind a feature flag" }],
    },
  ] as const;

  it("includes only answered questions and reports the rest as missing", () => {
    expect(
      buildPartialPendingUserInputAnswers(questions, {
        scope: { selectedOptionLabels: ["Orchestration-first"] },
        rollout: { customAnswer: "Ship to beta first" },
      }),
    ).toEqual({
      answers: {
        scope: "Orchestration-first",
        rollout: "Ship to beta first",
      },
      missingQuestionIds: ["compat"],
    });
  });

  it("returns no answers when nothing is answered", () => {
    expect(buildPartialPendingUserInputAnswers(questions, {})).toEqual({
      answers: {},
      missingQuestionIds: ["scope", "compat", "rollout"],
    });
  });
});

describe("nextUnansweredQuestionIndex", () => {
  const questions = [
    { id: "a", header: "A", question: "First?", options: [] },
    { id: "b", header: "B", question: "Second?", options: [] },
    { id: "c", header: "C", question: "Third?", options: [] },
  ] as const;

  it("skips answered questions after the current index", () => {
    expect(
      nextUnansweredQuestionIndex(
        questions,
        {
          a: { customAnswer: "one" },
          b: { customAnswer: "two" },
        },
        0,
      ),
    ).toBe(2);
  });

  it("wraps back to the first unanswered question", () => {
    expect(nextUnansweredQuestionIndex(questions, { b: { customAnswer: "two" } }, -1)).toBe(0);
    expect(nextUnansweredQuestionIndex(questions, { a: { customAnswer: "one" } }, 2)).toBe(1);
  });

  it("returns null when every question is answered", () => {
    expect(
      nextUnansweredQuestionIndex(
        questions,
        {
          a: { customAnswer: "one" },
          b: { customAnswer: "two" },
          c: { customAnswer: "three" },
        },
        0,
      ),
    ).toBeNull();
  });

  it("returns null for an empty question list", () => {
    expect(nextUnansweredQuestionIndex([], {}, -1)).toBeNull();
  });
});

describe("hasCompletePendingUserInputAnswers", () => {
  it("accepts non-empty string and array answers", () => {
    expect(
      hasCompletePendingUserInputAnswers({
        language: "TypeScript",
        features: ["Auth", "Testing"],
      }),
    ).toBe(true);
  });

  it("rejects null and empty answers before dispatch", () => {
    expect(
      hasCompletePendingUserInputAnswers({
        language: null,
        features: [],
      }),
    ).toBe(false);
  });
});

describe("pending user input question progress", () => {
  const questions = [
    {
      id: "scope",
      header: "Scope",
      question: "What should the plan target first?",
      options: [
        {
          label: "Orchestration-first",
          description: "Focus on orchestration first",
        },
      ],
    },
    {
      id: "compat",
      header: "Compat",
      question: "How strict should compatibility be?",
      options: [
        {
          label: "Keep current envelope",
          description: "Preserve current wire format",
        },
      ],
    },
  ] as const;

  it("derives the active question and advancement state", () => {
    expect(
      derivePendingUserInputProgress(
        questions,
        {
          scope: {
            selectedOptionLabels: ["Orchestration-first"],
          },
        },
        0,
      ),
    ).toMatchObject({
      questionIndex: 0,
      activeQuestion: questions[0],
      selectedOptionLabels: ["Orchestration-first"],
      customAnswer: "",
      resolvedAnswer: "Orchestration-first",
      answeredQuestionCount: 1,
      isLastQuestion: false,
      isComplete: false,
      canAdvance: true,
      firstUnansweredQuestionIndex: 1,
    });
  });

  it("tracks the first unanswered question across the card", () => {
    expect(
      derivePendingUserInputProgress(
        questions,
        {
          scope: { selectedOptionLabels: ["Orchestration-first"] },
          compat: { selectedOptionLabels: ["Keep current envelope"] },
        },
        1,
      ),
    ).toMatchObject({
      isComplete: true,
      firstUnansweredQuestionIndex: null,
    });
  });
});

describe("splitRecommendedOptionLabel", () => {
  it("strips a trailing (Recommended) in any case", () => {
    expect(splitRecommendedOptionLabel("16px everywhere (Recommended)")).toEqual({
      label: "16px everywhere",
      recommended: true,
    });
    expect(splitRecommendedOptionLabel("Keep it (recommended) ")).toEqual({
      label: "Keep it",
      recommended: true,
    });
  });

  it("leaves other labels unchanged", () => {
    expect(splitRecommendedOptionLabel("Recommended defaults")).toEqual({
      label: "Recommended defaults",
      recommended: false,
    });
    expect(splitRecommendedOptionLabel("(Recommended)")).toEqual({
      label: "(Recommended)",
      recommended: false,
    });
  });
});
