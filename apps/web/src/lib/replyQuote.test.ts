import { MessageId } from "@fhra/contracts";
import { describe, expect, it } from "vitest";

import {
  appendReplyQuoteToPrompt,
  createComposerReplyQuote,
  extractTrailingReplyQuote,
  formatReplyQuoteQueuePreview,
  normalizeComposerReplyQuote,
} from "./replyQuote";
import { deriveDisplayedUserMessageState } from "./terminalContext";
import { appendAssistantSelectionsToPrompt } from "./assistantSelections";

describe("replyQuote", () => {
  it("normalizes message id and text and rejects empty input", () => {
    expect(
      normalizeComposerReplyQuote({ messageId: "  m1  ", text: "\n\nhello\nworld\n" }),
    ).toEqual({ messageId: "m1", text: "hello\nworld" });
    expect(normalizeComposerReplyQuote({ messageId: "", text: "x" })).toBeNull();
    expect(normalizeComposerReplyQuote({ messageId: "m1", text: "  " })).toBeNull();
    expect(createComposerReplyQuote({ messageId: "m1", text: "x" })).toEqual({
      messageId: "m1",
      text: "x",
    });
  });

  it("round-trips append -> extract with multiline text", () => {
    const quote = { messageId: "msg-1", text: "First line\n\nSecond paragraph (with md **bold**)" };
    const prompt = appendReplyQuoteToPrompt("thanks, and also", quote);
    const extracted = extractTrailingReplyQuote(prompt);
    expect(extracted.promptText).toBe("thanks, and also");
    expect(extracted.replyQuote).toEqual({ assistantMessageId: "msg-1", text: quote.text });
  });

  it("quote-only prompt extracts to empty text", () => {
    const prompt = appendReplyQuoteToPrompt("", { messageId: "m2", text: "only quote" });
    const extracted = extractTrailingReplyQuote(prompt);
    expect(extracted.promptText).toBe("");
    expect(extracted.replyQuote?.assistantMessageId).toBe("m2");
  });

  it("does not extract a block without the expected header", () => {
    const prompt = 'text\n\n<reply_to assistant_message="m3">\nfree text\n</reply_to>';
    const extracted = extractTrailingReplyQuote(prompt);
    expect(extracted.promptText).toBe(prompt);
    expect(extracted.replyQuote).toBeNull();
  });

  it("formatReplyQuoteQueuePreview uses the first line", () => {
    expect(formatReplyQuoteQueuePreview({ messageId: "m1", text: "hello there\nmore" })).toBe(
      "Reply: hello there",
    );
  });

  it("deriveDisplayedUserMessageState strips quote innermost, before assistant selections", () => {
    const selections = [
      {
        id: "sel-1",
        assistantMessageId: MessageId.makeUnsafe("assistant-1"),
        text: "quoted snippet",
      },
    ];
    const prompt = appendAssistantSelectionsToPrompt(
      appendReplyQuoteToPrompt("follow up", { messageId: "assistant-1", text: "the answer" }),
      selections,
    );
    const displayed = deriveDisplayedUserMessageState(prompt, {
      messageId: MessageId.makeUnsafe("user-1"),
    });
    expect(displayed.visibleText).toBe("follow up");
    expect(displayed.copyText).toBe("follow up");
    expect(displayed.replyQuote).toEqual({ assistantMessageId: "assistant-1", text: "the answer" });
    expect(displayed.assistantSelections).toHaveLength(1);
  });
});
