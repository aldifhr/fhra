// FILE: customOpenAiCompatible.test.ts
// Purpose: Verifies the custom-provider turn against a fake OpenAI-compatible
//          endpoint: message translation, streaming, and Fhra's tool executor.
// Layer: Server provider tests
// Exports: Vitest suites for customOpenAiCompatible.ts

import { describe, expect, it, vi } from "vitest";

import type { UniversalToolCallingEvent } from "@fhra/shared/universalToolCalling";

import {
  streamCustomProviderTurn,
  toCustomProviderModelMessages,
} from "./customOpenAiCompatible.ts";

const encoder = new TextEncoder();

function sseResponse(chunks: ReadonlyArray<string>): Response {
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}

function completionChunk(payload: Record<string, unknown>): string {
  return `data: ${JSON.stringify({ id: "chatcmpl_1", object: "chat.completion.chunk", created: 0, model: "faray", ...payload })}\n\n`;
}

const DONE = "data: [DONE]\n\n";

function toolCallResponse(): Response {
  return sseResponse([
    completionChunk({
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "call_1",
                type: "function",
                function: { name: "shell", arguments: '{"command":"ls"}' },
              },
            ],
          },
          finish_reason: null,
        },
      ],
    }),
    completionChunk({
      choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
    }),
    DONE,
  ]);
}

function textResponse(text: string): Response {
  return sseResponse([
    completionChunk({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] }),
    completionChunk({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }),
    DONE,
  ]);
}

function requestBody(init: RequestInit | undefined): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe("streamCustomProviderTurn", () => {
  it("streams text from the endpoint", async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      textResponse("Hello from 9router"),
    );

    const events: UniversalToolCallingEvent[] = [];
    for await (const event of streamCustomProviderTurn({
      provider: { name: "9Router", baseUrl: "http://127.0.0.1:20128/v1", apiKey: "" },
      model: "faray",
      messages: [{ role: "user", content: "hi" }],
      tools: [],
      executeTool: async () => "",
      fetch: fetch as unknown as typeof globalThis.fetch,
    })) {
      events.push(event);
    }

    expect(events.filter((event) => event.type === "text-delta")).toEqual([
      { type: "text-delta", text: "Hello from 9router" },
    ]);
    expect(events.at(-1)).toEqual({ type: "done", finishReason: "stop" });
  });

  it("runs a tool through the executor and sends its result back", async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      fetch.mock.calls.length === 1 ? toolCallResponse() : textResponse("listed"),
    );
    const executeTool = vi.fn(async () => "file-a\nfile-b");

    const events: UniversalToolCallingEvent[] = [];
    for await (const event of streamCustomProviderTurn({
      provider: { name: "9Router", baseUrl: "http://127.0.0.1:20128/v1", apiKey: "secret" },
      model: "faray",
      messages: [{ role: "user", content: "list files" }],
      tools: [
        {
          name: "shell",
          description: "Run a shell command",
          inputSchema: {
            type: "object",
            properties: { command: { type: "string" } },
            required: ["command"],
          },
        },
      ],
      executeTool,
      fetch: fetch as unknown as typeof globalThis.fetch,
    })) {
      events.push(event);
    }

    expect(executeTool).toHaveBeenCalledWith({ name: "shell", args: { command: "ls" } });
    expect(events.filter((event) => event.type === "tool-call")).toEqual([
      { type: "tool-call", call: { id: "call_1", name: "shell", arguments: '{"command":"ls"}' } },
    ]);
    expect(events.at(-1)).toEqual({ type: "done", finishReason: "stop" });

    // The endpoint receives the declared tool and, on the next round, its result.
    const firstRequest = requestBody(fetch.mock.calls[0]?.[1]);
    expect(firstRequest.tools).toEqual([
      expect.objectContaining({
        type: "function",
        function: expect.objectContaining({ name: "shell" }),
      }),
    ]);
    const secondRequest = requestBody(fetch.mock.calls[1]?.[1]);
    expect(secondRequest.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: "tool",
          tool_call_id: "call_1",
          content: "file-a\nfile-b",
        }),
      ]),
    );
  });
});

describe("toCustomProviderModelMessages", () => {
  it("keeps a tool result attached to the call that produced it", () => {
    expect(
      toCustomProviderModelMessages([
        { role: "user", content: "list" },
        {
          role: "assistant",
          content: "",
          toolCalls: [{ id: "call_1", name: "shell", arguments: '{"command":"ls"}' }],
        },
        { role: "tool", toolCallId: "call_1", content: "done" },
      ]),
    ).toEqual([
      { role: "user", content: "list" },
      {
        role: "assistant",
        content: [
          {
            type: "tool-call",
            toolCallId: "call_1",
            toolName: "shell",
            input: { command: "ls" },
          },
        ],
      },
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: "call_1",
            toolName: "shell",
            output: { type: "text", value: "done" },
          },
        ],
      },
    ]);
  });
});
