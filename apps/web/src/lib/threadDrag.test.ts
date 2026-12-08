import { ThreadId } from "@fhra/contracts";
import { describe, expect, it } from "vitest";

import { isThreadDragTransfer, readThreadDragPayload, THREAD_DRAG_MIME } from "./threadDrag";

const OTHER = ThreadId.makeUnsafe("thread-other");

describe("thread drag transfer", () => {
  it("detects the thread MIME and ignores file drags", () => {
    expect(isThreadDragTransfer({ types: [THREAD_DRAG_MIME] })).toBe(true);
    expect(isThreadDragTransfer({ types: ["Files"] })).toBe(false);
  });

  it("parses a valid payload and rejects malformed data", () => {
    expect(readThreadDragPayload({ getData: () => JSON.stringify({ threadId: OTHER }) })).toEqual({
      threadId: OTHER,
    });
    expect(readThreadDragPayload({ getData: () => "" })).toBeNull();
    expect(readThreadDragPayload({ getData: () => "{not json" })).toBeNull();
    expect(readThreadDragPayload({ getData: () => JSON.stringify({ threadId: 7 }) })).toBeNull();
  });
});
