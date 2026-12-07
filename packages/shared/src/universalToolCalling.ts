// FILE: universalToolCalling.ts
// Purpose: Provider-agnostic tool-calling shape shared by custom providers: tool
//          definitions, transcript messages, stream events, and the argument checks
//          every adapter needs. The wire protocol itself lives in its adapter.
// Layer: Shared runtime utility (no provider process, no Fhra server imports)
// Exports: universal tool/chat/event types, isUniversalToolName,
//          parseUniversalToolArguments

/**
 * One tool the model may call, already independent of any runtime's protocol.
 * `inputSchema` is JSON Schema, the shape MCP and OpenAI both accept.
 */
export interface UniversalToolDefinition {
  readonly name: string;
  readonly description?: string;
  readonly inputSchema: Record<string, unknown>;
  /** The call only reads; approval surfaces can skip their destructive warning. */
  readonly readOnly?: boolean;
}

export interface UniversalToolCall {
  readonly id: string;
  readonly name: string;
  /** The arguments exactly as the provider streamed them, still unparsed. */
  readonly arguments: string;
}

export type UniversalToolCallingMessage =
  | { readonly role: "system"; readonly content: string }
  | { readonly role: "user"; readonly content: string }
  | {
      readonly role: "assistant";
      readonly content: string;
      readonly toolCalls?: ReadonlyArray<UniversalToolCall>;
    }
  | {
      readonly role: "tool";
      readonly toolCallId: string;
      readonly content: string;
      readonly isError?: boolean;
    };

export type UniversalToolChoice = "auto" | "none" | "required" | { readonly name: string };

export interface UniversalToolCallingRequest {
  readonly model: string;
  readonly messages: ReadonlyArray<UniversalToolCallingMessage>;
  readonly tools: ReadonlyArray<UniversalToolDefinition>;
  readonly toolChoice?: UniversalToolChoice;
  readonly signal?: AbortSignal;
}

/**
 * One adapter event. Text and reasoning deltas stream before the calls they
 * introduce, and `done` closes the turn once every delta has arrived.
 */
export type UniversalToolCallingEvent =
  | { readonly type: "text-delta"; readonly text: string }
  | { readonly type: "reasoning-delta"; readonly text: string }
  | { readonly type: "tool-call"; readonly call: UniversalToolCall }
  | {
      readonly type: "tool-result";
      readonly result: UniversalToolResult;
    }
  | {
      readonly type: "usage";
      readonly inputTokens: number | null;
      readonly outputTokens: number | null;
    }
  /** The SDK's own messages for this turn, so the caller keeps the exact transcript. */
  | {
      readonly type: "messages";
      readonly messages: ReadonlyArray<UniversalToolCallingMessage>;
    }
  | { readonly type: "done"; readonly finishReason: string | null };

/** One executed call's output, already settled to text. */
export interface UniversalToolResult {
  readonly id: string;
  readonly name: string;
  readonly output: string;
  readonly isError?: boolean;
}

/** One transport (one wire protocol) behind the shared turn loop. */
export interface UniversalToolCallingAdapter {
  readonly stream: (
    request: UniversalToolCallingRequest,
  ) => AsyncIterable<UniversalToolCallingEvent>;
}

// OpenAI accepts only these characters in a function name, at most 64 of them.
// An unusable name is dropped rather than sent: a provider rejects the whole
// request, not just that tool.
const FUNCTION_NAME = /^[A-Za-z0-9_-]{1,64}$/u;

export function isUniversalToolName(name: string): boolean {
  return FUNCTION_NAME.test(name);
}

export type UniversalToolArguments =
  | { readonly ok: true; readonly value: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly error: string };

/**
 * Parses a call's arguments. An empty string is the provider's way of saying
 * "no arguments"; anything else must be one JSON object, and a malformed value
 * becomes a tool result error rather than an exception inside the turn loop.
 */
export function parseUniversalToolArguments(argumentsText: string): UniversalToolArguments {
  const trimmed = argumentsText.trim();
  if (!trimmed) {
    return { ok: true, value: {} };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "Tool arguments were not valid JSON." };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Tool arguments were not a JSON object." };
  }
  return { ok: true, value: parsed as Record<string, unknown> };
}
