// FILE: customOpenAiCompatible.ts
// Purpose: Runs one custom-provider turn (an OpenAI-compatible endpoint) through the
//          AI SDK: streaming, tool calls, and Fhra's tool executor. Fhra owns the tool
//          catalog and approval; the SDK owns the wire protocol and the turn loop.
// Layer: Server provider support (no session, no process)
// Exports: customProviderModel, streamCustomProviderTurn, CustomProviderTurnInput,
//          toCustomProviderModelMessages, toUniversalMessages

import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { CustomProvider } from "@fhra/contracts";
import {
  isUniversalToolName,
  parseUniversalToolArguments,
  type UniversalToolCallingEvent,
  type UniversalToolCallingMessage,
  type UniversalToolDefinition,
} from "@fhra/shared/universalToolCalling";
import {
  jsonSchema,
  stepCountIs,
  streamText,
  tool,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from "ai";

export interface CustomProviderToolExecution {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface CustomProviderTurnInput {
  /** The configured endpoint; the model must be one its catalog reported. */
  readonly provider: Pick<CustomProvider, "name" | "baseUrl" | "apiKey">;
  readonly model: string;
  readonly messages: ReadonlyArray<UniversalToolCallingMessage>;
  readonly tools: ReadonlyArray<UniversalToolDefinition>;
  /**
   * Runs one call. Fhra's approval gate lives here: a declined call returns a
   * tool result the model reads as a refusal, never a thrown error.
   */
  readonly executeTool: (call: CustomProviderToolExecution) => Promise<string>;
  readonly signal?: AbortSignal;
  /** Tool rounds one turn may run before the model must answer in text. */
  readonly maxSteps?: number;
  /** Test seam: the SDK's fetch, so a turn can be asserted without a network. */
  readonly fetch?: typeof globalThis.fetch;
}

const DEFAULT_MAX_STEPS = 32;

export function customProviderModel(input: {
  readonly provider: Pick<CustomProvider, "name" | "baseUrl" | "apiKey">;
  readonly model: string;
  readonly fetch?: typeof globalThis.fetch;
}): LanguageModel {
  const apiKey = input.provider.apiKey.trim();
  const provider = createOpenAICompatible({
    name: input.provider.name.trim() || "custom",
    baseURL: input.provider.baseUrl.trim().replace(/\/+$/u, ""),
    ...(apiKey ? { apiKey } : {}),
    ...(input.fetch ? { fetch: input.fetch } : {}),
  });
  return provider.chatModel(input.model);
}

function toToolResultNameMap(
  messages: ReadonlyArray<UniversalToolCallingMessage>,
): Map<string, string> {
  const names = new Map<string, string>();
  for (const message of messages) {
    if (message.role !== "assistant" || !message.toolCalls) continue;
    for (const call of message.toolCalls) {
      names.set(call.id, call.name);
    }
  }
  return names;
}

/** Translates Fhra's transcript to the model messages the SDK sends. */
export function toCustomProviderModelMessages(
  messages: ReadonlyArray<UniversalToolCallingMessage>,
): ModelMessage[] {
  const toolNames = toToolResultNameMap(messages);
  const translated: ModelMessage[] = [];
  for (const message of messages) {
    if (message.role === "system" || message.role === "user") {
      translated.push({ role: message.role, content: message.content });
      continue;
    }
    if (message.role === "assistant") {
      const content = [
        ...(message.content ? [{ type: "text" as const, text: message.content }] : []),
        ...(message.toolCalls ?? []).map((call) => {
          const parsed = parseUniversalToolArguments(call.arguments);
          return {
            type: "tool-call" as const,
            toolCallId: call.id,
            toolName: call.name,
            input: parsed.ok ? parsed.value : {},
          };
        }),
      ];
      if (content.length > 0) {
        translated.push({ role: "assistant", content });
      }
      continue;
    }
    translated.push({
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: message.toolCallId,
          toolName: toolNames.get(message.toolCallId) ?? "unknown_tool",
          output: { type: "text", value: message.content },
        },
      ],
    });
  }
  return translated;
}

/**
 * Translates the SDK's response messages back to Fhra's transcript, so the next
 * turn continues from exactly the tool calls and results the model saw.
 */
export function toUniversalMessages(
  messages: ReadonlyArray<ModelMessage>,
): UniversalToolCallingMessage[] {
  const translated: UniversalToolCallingMessage[] = [];
  for (const message of messages) {
    if (message.role === "system") {
      translated.push({ role: "system", content: message.content });
      continue;
    }
    if (message.role === "user") {
      const text =
        typeof message.content === "string"
          ? message.content
          : message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
      if (text) translated.push({ role: "user", content: text });
      continue;
    }
    if (message.role === "assistant") {
      const parts = typeof message.content === "string" ? [] : message.content;
      const text =
        typeof message.content === "string"
          ? message.content
          : parts.map((part) => (part.type === "text" ? part.text : "")).join("");
      const toolCalls = parts.flatMap((part) =>
        part.type === "tool-call"
          ? [
              {
                id: part.toolCallId,
                name: part.toolName,
                arguments: JSON.stringify(part.input ?? {}),
              },
            ]
          : [],
      );
      if (text || toolCalls.length > 0) {
        translated.push({
          role: "assistant",
          content: text,
          ...(toolCalls.length > 0 ? { toolCalls } : {}),
        });
      }
      continue;
    }
    for (const part of message.content) {
      if (part.type !== "tool-result") continue;
      const output = part.output;
      translated.push({
        role: "tool",
        toolCallId: part.toolCallId,
        content:
          output.type === "text"
            ? output.value
            : output.type === "error-text"
              ? `Error: ${output.value}`
              : JSON.stringify(output),
        ...(output.type === "error-text" ? { isError: true } : {}),
      });
    }
  }
  return translated;
}

function toToolSet(input: CustomProviderTurnInput): ToolSet {
  const tools: ToolSet = {};
  for (const definition of input.tools) {
    // A name the provider could never accept would fail its whole request.
    if (!isUniversalToolName(definition.name)) continue;
    tools[definition.name] = tool({
      ...(definition.description?.trim() ? { description: definition.description } : {}),
      inputSchema: jsonSchema(definition.inputSchema),
      execute: async (args: unknown) => {
        const parsed = args === undefined ? {} : args;
        return input.executeTool({
          name: definition.name,
          args: (typeof parsed === "object" && parsed !== null ? parsed : {}) as Record<
            string,
            unknown
          >,
        });
      },
    });
  }
  return tools;
}

/**
 * The SDK JSON-encodes a text result for tools without an output schema, while
 * the stored transcript keeps the raw value. Unwrap only a JSON string so both
 * views agree; any other text is returned untouched.
 */
function textToolOutput(value: string): string {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "string" ? parsed : value;
  } catch {
    return value;
  }
}

/**
 * Streams one turn: text and reasoning deltas, each tool call as it is proposed,
 * then `done`. The SDK runs the tool loop itself, calling `executeTool` for every
 * call, so approvals and tool execution stay inside Fhra while the wire protocol
 * stays in the SDK.
 */
export async function* streamCustomProviderTurn(
  input: CustomProviderTurnInput,
): AsyncGenerator<UniversalToolCallingEvent> {
  const result = streamText({
    model: customProviderModel({
      provider: input.provider,
      model: input.model,
      ...(input.fetch ? { fetch: input.fetch } : {}),
    }),
    messages: toCustomProviderModelMessages(input.messages),
    tools: toToolSet(input),
    stopWhen: stepCountIs(input.maxSteps ?? DEFAULT_MAX_STEPS),
    maxRetries: 0,
    ...(input.signal ? { abortSignal: input.signal } : {}),
  });

  for await (const part of result.fullStream) {
    switch (part.type) {
      case "text-delta":
        if (part.text) {
          yield { type: "text-delta", text: part.text };
        }
        break;
      case "reasoning-delta":
        if (part.text) {
          yield { type: "reasoning-delta", text: part.text };
        }
        break;
      case "tool-call":
        yield {
          type: "tool-call",
          call: {
            id: part.toolCallId,
            name: part.toolName,
            arguments: JSON.stringify(part.input ?? {}),
          },
        };
        break;
      case "tool-result": {
        const output = part.output;
        yield {
          type: "tool-result",
          result: {
            id: part.toolCallId,
            name: part.toolName,
            output:
              output.type === "text"
                ? textToolOutput(output.value)
                : output.type === "error-text"
                  ? `Error: ${output.value}`
                  : JSON.stringify(output),
            ...(output.type === "error-text" ? { isError: true } : {}),
          },
        };
        break;
      }
      default:
        break;
    }
  }

  // The SDK's own message history carries every tool call and result exactly as
  // the model saw them; the caller continues from this instead of rebuilding it.
  yield { type: "messages", messages: toUniversalMessages(await result.responseMessages) };
  yield { type: "done", finishReason: await result.finishReason };
}
