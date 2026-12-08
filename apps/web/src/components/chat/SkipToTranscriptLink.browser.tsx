// FILE: SkipToTranscriptLink.browser.tsx
// Purpose: Verifies the shell's skip control appears with a transcript and focuses it.

import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "../../index.css";
import {
  focusChatTranscript,
  getChatTranscriptTargetAvailable,
  registerChatTranscriptTarget,
} from "~/lib/chatTranscriptTarget";
import { SkipToTranscriptLink } from "./SkipToTranscriptLink";

let root: Root;
let host: HTMLDivElement;
let transcript: HTMLDivElement;
let unregisterTranscript: (() => void) | null = null;

function render() {
  flushSync(() => {
    root.render(<SkipToTranscriptLink />);
  });
}

function skipButton(): HTMLButtonElement | null {
  return host.querySelector("button");
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  transcript = document.createElement("div");
  transcript.tabIndex = -1;
  transcript.textContent = "Conversation";
  document.body.append(transcript);
});

afterEach(() => {
  flushSync(() => {
    root.unmount();
  });
  unregisterTranscript?.();
  unregisterTranscript = null;
  transcript.remove();
  host.remove();
  expect(getChatTranscriptTargetAvailable()).toBe(false);
});

describe("SkipToTranscriptLink", () => {
  it("renders no control until a transcript can take focus", async () => {
    render();
    await vi.waitFor(() => {
      expect(skipButton()).toBeNull();
    });

    flushSync(() => {
      unregisterTranscript = registerChatTranscriptTarget(transcript);
    });
    await vi.waitFor(() => {
      expect(skipButton()?.textContent).toBe("Skip to conversation");
    });
  });

  it("keeps the control out of the layout until it takes keyboard focus", async () => {
    flushSync(() => {
      unregisterTranscript = registerChatTranscriptTarget(transcript);
    });
    render();

    const button = await vi.waitFor(() => {
      const found = skipButton();
      expect(found).not.toBeNull();
      return found!;
    });
    expect(button.className).toContain("sr-only");
    expect(button.className).toContain("focus-visible:not-sr-only");
  });

  it("moves focus into the conversation", async () => {
    flushSync(() => {
      unregisterTranscript = registerChatTranscriptTarget(transcript);
    });
    render();

    const button = await vi.waitFor(() => {
      const found = skipButton();
      expect(found).not.toBeNull();
      return found!;
    });
    flushSync(() => {
      button.click();
    });

    expect(document.activeElement).toBe(transcript);
    expect(focusChatTranscript()).toBe(true);
  });
});
