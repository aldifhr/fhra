// FILE: replyQuote.ts
// Purpose: Normalize, serialize, and strip whole-message reply quotes from user prompts.
// Layer: Chat composer and transcript helpers

export const REPLY_QUOTE_TEXT_MAX_CHARS = 4_000;

export interface ComposerReplyQuoteDraft {
  messageId: string;
  text: string;
}

export interface ParsedReplyQuoteEntry {
  assistantMessageId: string;
  text: string;
}

export interface ExtractedReplyQuote {
  promptText: string;
  replyQuote: ParsedReplyQuoteEntry | null;
}

const TRAILING_REPLY_QUOTE_PATTERN =
  /\n*<reply_to assistant_message="([^"]*)">\n([\s\S]*?)\n<\/reply_to>\s*$/;

export function normalizeReplyQuoteText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/^\n+|\n+$/g, "")
    .trim();
}

export function truncateReplyQuoteText(text: string): string {
  if (text.length <= REPLY_QUOTE_TEXT_MAX_CHARS) {
    return text;
  }
  return `${text.slice(0, REPLY_QUOTE_TEXT_MAX_CHARS).trimEnd()}…`;
}

export function normalizeComposerReplyQuote(
  quote: Pick<ComposerReplyQuoteDraft, "messageId" | "text">,
): ComposerReplyQuoteDraft | null {
  const messageId = quote.messageId.trim();
  const text = normalizeReplyQuoteText(quote.text);
  if (messageId.length === 0 || text.length === 0) {
    return null;
  }
  return {
    messageId,
    text: truncateReplyQuoteText(text),
  };
}

export function createComposerReplyQuote(input: {
  messageId: string;
  text: string;
}): ComposerReplyQuoteDraft | null {
  return normalizeComposerReplyQuote(input);
}

export function formatReplyQuoteQueuePreview(quote: ComposerReplyQuoteDraft): string {
  const firstLine = normalizeReplyQuoteText(quote.text).split("\n")[0]?.trim() ?? "";
  const snippet = firstLine.length > 80 ? `${firstLine.slice(0, 80).trimEnd()}…` : firstLine;
  return snippet.length > 0 ? `Reply: ${snippet}` : "Reply";
}

export function buildReplyQuotePromptBlock(quote: ComposerReplyQuoteDraft): string {
  const normalized = normalizeComposerReplyQuote(quote);
  if (!normalized) {
    return "";
  }
  const lines: string[] = [
    `<reply_to assistant_message="${normalized.messageId}">`,
    "Replying to an earlier assistant message:",
  ];
  for (const line of normalized.text.split("\n")) {
    lines.push(line.length > 0 ? `  ${line}` : "");
  }
  lines.push("</reply_to>");
  return lines.join("\n");
}

export function appendReplyQuoteToPrompt(
  prompt: string,
  quote: ComposerReplyQuoteDraft | null | undefined,
): string {
  const block = quote ? buildReplyQuotePromptBlock(quote) : "";
  const trimmedPrompt = prompt.trim();
  if (block.length === 0) {
    return trimmedPrompt;
  }
  return trimmedPrompt.length > 0 ? `${trimmedPrompt}\n\n${block}` : block;
}

function parseReplyQuoteBlock(block: string): ParsedReplyQuoteEntry | null {
  const lines = block.split("\n");
  const header = lines[0]?.trim();
  if (header !== "Replying to an earlier assistant message:") {
    return null;
  }
  const bodyLines: string[] = [];
  for (const line of lines.slice(1)) {
    bodyLines.push(line.startsWith("  ") ? line.slice(2) : line);
  }
  const text = normalizeReplyQuoteText(bodyLines.join("\n"));
  if (text.length === 0) {
    return null;
  }
  return { assistantMessageId: "", text: truncateReplyQuoteText(text) };
}

export function extractTrailingReplyQuote(prompt: string): ExtractedReplyQuote {
  const match = TRAILING_REPLY_QUOTE_PATTERN.exec(prompt);
  if (!match) {
    return { promptText: prompt, replyQuote: null };
  }
  const assistantMessageId = (match[1] ?? "").trim();
  const parsed = parseReplyQuoteBlock(match[2] ?? "");
  if (!parsed || assistantMessageId.length === 0) {
    return { promptText: prompt, replyQuote: null };
  }
  return {
    promptText: prompt.slice(0, match.index).replace(/\n+$/, ""),
    replyQuote: { assistantMessageId, text: parsed.text },
  };
}
