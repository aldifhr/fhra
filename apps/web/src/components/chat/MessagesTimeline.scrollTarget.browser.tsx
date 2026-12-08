// FILE: MessagesTimeline.scrollTarget.browser.tsx
// Purpose: Verifies the virtualized list exposes its scroll container as the focusable transcript region.

import { LegendList, type LegendListRef } from "@legendapp/list/react";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "../../index.css";
import {
  CHAT_TRANSCRIPT_REGION_PROPS,
  focusChatTranscript,
  getChatTranscriptTargetAvailable,
  registerChatTranscriptTarget,
} from "~/lib/chatTranscriptTarget";

const ITEMS = ["first row", "second row", "third row"];

let root: Root;
let host: HTMLDivElement;

// The same shape as ChatTranscriptPane: the list owns its scroll container, so the pane
// reads the element back from the list handle and registers it for the shell.
function TranscriptList() {
  const listRef = useRef<LegendListRef | null>(null);
  useEffect(() => {
    const element = listRef.current?.getScrollableNode?.();
    return element ? registerChatTranscriptTarget(element) : undefined;
  }, []);
  return (
    <div style={{ height: "320px", width: "480px" }}>
      <LegendList
        ref={listRef}
        data={ITEMS}
        keyExtractor={(item: string) => item}
        renderItem={({ item }) => <div>{item}</div>}
        style={{ height: "100%" }}
        {...CHAT_TRANSCRIPT_REGION_PROPS}
        aria-label="Conversation"
      />
    </div>
  );
}

function render() {
  flushSync(() => {
    root.render(<TranscriptList />);
  });
}

function transcriptRegion(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="region"]');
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
  expect(getChatTranscriptTargetAvailable()).toBe(false);
});

describe("transcript scroll target", () => {
  it("carries the region name and focus target on the scroll container", async () => {
    render();

    const region = await vi.waitFor(() => {
      const found = transcriptRegion();
      expect(found).not.toBeNull();
      return found!;
    });
    expect(region.getAttribute("aria-label")).toBe("Conversation");
    expect(region.getAttribute("tabindex")).toBe("-1");
  });

  it("registers the scroll container so the shell can focus it", async () => {
    render();

    const region = await vi.waitFor(() => {
      expect(getChatTranscriptTargetAvailable()).toBe(true);
      const found = transcriptRegion();
      expect(found).not.toBeNull();
      return found!;
    });
    expect(focusChatTranscript()).toBe(true);
    expect(document.activeElement).toBe(region);
  });
});
