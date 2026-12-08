import "../../index.css";
import type { UserInputQuestion } from "@fhra/contracts";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { ComposerPendingUserInputPicks } from "./ComposerPendingUserInputPicks";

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
  {
    id: "rollout",
    header: "Rollout",
    question: "How should this roll out?",
    options: [{ label: "Behind a flag", description: "Gate behind a feature flag" }],
  },
];

describe("ComposerPendingUserInputPicks", () => {
  it("shows a jumpable chip for every answered question", async () => {
    const onSelectQuestion = vi.fn();
    const screen = await render(
      <ComposerPendingUserInputPicks
        questions={questions}
        answers={{
          scope: { selectedOptionLabels: ["Orchestration-first"] },
          rollout: { customAnswer: "Ship to beta first" },
        }}
        activeQuestionIndex={1}
        isResponding={false}
        onSelectQuestion={onSelectQuestion}
      />,
    );

    await screen.getByRole("button", { name: "Go to question 1" }).click();
    expect(onSelectQuestion).toHaveBeenCalledWith(0);
    expect(screen.container.textContent).toContain("Orchestration-first");
    expect(screen.container.textContent).toContain("Ship to beta first");
  });

  it("renders nothing with fewer than two questions", async () => {
    const screen = await render(
      <ComposerPendingUserInputPicks
        questions={[questions[0]!]}
        answers={{ scope: { selectedOptionLabels: ["Orchestration-first"] } }}
        activeQuestionIndex={0}
        isResponding={false}
        onSelectQuestion={vi.fn()}
      />,
    );

    expect(screen.container.querySelector("button")).toBeNull();
  });

  it("marks the active question chip as the current step", async () => {
    const screen = await render(
      <ComposerPendingUserInputPicks
        questions={questions}
        answers={{
          scope: { selectedOptionLabels: ["Orchestration-first"] },
          compat: { selectedOptionLabels: ["Keep current envelope"] },
        }}
        activeQuestionIndex={1}
        isResponding={false}
        onSelectQuestion={vi.fn()}
      />,
    );

    await expect
      .element(screen.getByRole("button", { name: "Go to question 2" }))
      .toHaveAttribute("aria-current", "step");
    expect(
      screen
        .getByRole("button", { name: "Go to question 1" })
        .element()
        .getAttribute("aria-current"),
    ).toBeNull();
  });
});
