import { ApprovalRequestId } from "@fhra/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { PendingUserInput } from "../../session-logic";
import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";

const questions: PendingUserInput["questions"] = [
  {
    id: "scope",
    header: "Scope",
    question: "What should the plan target first?",
    options: [{ label: "Orchestration-first", description: "Focus on orchestration first" }],
  },
];

function pendingRequest(id: string): PendingUserInput {
  return {
    requestId: ApprovalRequestId.makeUnsafe(id),
    createdAt: "2026-10-06T19:53:00.000Z",
    questions,
  };
}

function renderPanel(pendingUserInputs: PendingUserInput[]) {
  return renderToStaticMarkup(
    <ComposerPendingUserInputPanel
      pendingUserInputs={pendingUserInputs}
      submissionVersion={0}
      isResponding={false}
      answers={{}}
      questionIndex={0}
      onToggleOption={() => null}
      onAdvance={() => {}}
      onPrevious={() => {}}
      onCancel={() => {}}
      onHide={() => {}}
    />,
  );
}

describe("ComposerPendingUserInputPanel request queue", () => {
  it("shows no queue label for a single pending request", () => {
    const markup = renderPanel([pendingRequest("request-1")]);

    expect(markup).toContain("What should the plan target first?");
    expect(markup).not.toContain("Request 1 of");
  });

  it("shows the position when more requests are waiting", () => {
    const markup = renderPanel([pendingRequest("request-1"), pendingRequest("request-2")]);

    expect(markup).toContain("Request 1 of 2");
    expect(markup).toContain("What should the plan target first?");
  });
});
