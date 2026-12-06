// FILE: ChatTranscriptAnnouncement.browser.tsx
// Purpose: Verifies the transcript live region speaks response start and finish, and stays quiet on open.

import { ThreadId } from "@fhra/contracts";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "../../index.css";
import type { ChatMessage } from "../../types";
import { ChatTranscriptAnnouncement } from "./ChatTranscriptAnnouncement";

const THREAD_ID = ThreadId.makeUnsafe("announce-thread");

let root: Root;
let host: HTMLDivElement;

function assistantMessage(id: string, streaming: boolean, createdAt: string): ChatMessage {
  return {
    id,
    role: "assistant",
    text: "Working through the change.",
    createdAt,
    streaming,
  } as ChatMessage;
}

function render(messages: ChatMessage[]) {
  flushSync(() => {
    root.render(<ChatTranscriptAnnouncement threadId={THREAD_ID} messages={messages} />);
  });
}

function announcedText(): string {
  return host.querySelector('[role="status"]')?.textContent ?? "";
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => {
    root.unmount();
  });
  host.remove();
});

describe("ChatTranscriptAnnouncement", () => {
  it("announces the start and the finish of an answer", async () => {
    render([]);
    await vi.waitFor(() => {
      expect(announcedText()).toBe("");
    });

    const streaming = assistantMessage("a1", true, "2026-01-01T00:00:01.000Z");
    render([streaming]);
    await vi.waitFor(() => {
      expect(announcedText()).toBe("Assistant is responding.");
    });

    render([{ ...streaming, streaming: false }]);
    await vi.waitFor(() => {
      expect(announcedText()).toBe("Assistant response ready.");
    });
  });

  it("stays quiet when a conversation opens with its answers already complete", async () => {
    render([
      assistantMessage("a1", false, "2026-01-01T00:00:01.000Z"),
      assistantMessage("a2", false, "2026-01-01T00:00:02.000Z"),
    ]);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(announcedText()).toBe("");
  });

  it("announces the next answer after a finished one", async () => {
    render([]);
    const streaming = assistantMessage("a1", true, "2026-01-01T00:00:01.000Z");
    render([streaming]);
    await vi.waitFor(() => {
      expect(announcedText()).toBe("Assistant is responding.");
    });

    render([{ ...streaming, streaming: false }]);
    await vi.waitFor(() => {
      expect(announcedText()).toBe("Assistant response ready.");
    });

    render([
      { ...streaming, streaming: false },
      assistantMessage("a2", true, "2026-01-01T00:00:02.000Z"),
    ]);
    await vi.waitFor(() => {
      expect(announcedText()).toBe("Assistant is responding.");
    });
  });
});
