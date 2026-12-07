// FILE: CustomEndpointAdapter.ts
// Purpose: Runs a Settings → Providers → Custom providers endpoint as a live
//          provider session. Fhra owns the turn loop (customOpenAiCompatible), so
//          no CLI process is spawned: the adapter keeps the transcript and
//          streams the endpoint's text, tool calls, usage, and completion as
//          runtime events.
// Layer: Server provider adapter (in-process, no child process)
// Exports: CustomEndpointAdapterLive

import crypto from "node:crypto";

import {
  EventId,
  RuntimeItemId,
  RuntimeRequestId,
  ThreadId,
  TurnId,
  type CanonicalRequestType,
  type CustomEndpointProviderStartOptions,
  type CustomProvider,
  type ProviderApprovalDecision,
  type ProviderRuntimeEvent,
  type ProviderSession,
  type ProviderSessionStartInput,
  type ProviderTurnStartResult,
} from "@fhra/contracts";
import type { UniversalToolCallingMessage } from "@fhra/shared/universalToolCalling";
import { DateTime, Effect, Layer, Option, PubSub, Random, Stream } from "effect";

import { ServerSettingsService } from "../../serverSettings.ts";
import {
  BackgroundShellRegistry,
  customEndpointToolDefinitions,
  endpointToolApproval,
  executeCustomEndpointTool,
  type CustomEndpointToolHost,
} from "../customEndpointTools.ts";
import {
  streamCustomProviderTurn,
  type CustomProviderToolExecution,
} from "../customOpenAiCompatible.ts";
import {
  ProviderAdapterRequestError,
  ProviderAdapterSessionNotFoundError,
  ProviderAdapterValidationError,
  type ProviderAdapterError,
} from "../Errors.ts";
import type { ProviderAdapterShape } from "../Services/ProviderAdapter.ts";
import {
  CustomEndpointAdapter,
  type CustomEndpointAdapterShape,
} from "../Services/CustomEndpointAdapter.ts";

const PROVIDER = "customEndpoint" as const;

interface EndpointConnection {
  readonly name: string;
  readonly baseUrl: string;
  readonly apiKey: string;
  model: string;
}

interface PendingApproval {
  readonly requestType: CanonicalRequestType;
  readonly resolve: (decision: ProviderApprovalDecision) => void;
}

interface EndpointSession {
  session: ProviderSession;
  readonly connection: EndpointConnection;
  /**
   * The workspace and policy the turn's tools resolve against, captured at
   * start so a later turn reads the same sandbox decision.
   */
  toolHost: CustomEndpointToolHost;
  /**
   * The transcript this turn loop continues. An OpenAI-compatible endpoint keeps
   * no server-side session, so Fhra owns the conversation the model reads.
   */
  messages: UniversalToolCallingMessage[];
  controller: AbortController | null;
  activeTurnId: TurnId | null;
  inputTokens: number;
  outputTokens: number;
  /** Approval requests waiting for `respondToRequest`, keyed by their runtime id. */
  readonly pendingApprovals: Map<RuntimeRequestId, PendingApproval>;
  /** Tools the user approved for the rest of this session (`acceptForSession`). */
  readonly sessionApprovedTools: Set<string>;
}

/** Repeats of one identical call before the turn loop is told to stop. */
const MAX_IDENTICAL_TOOL_CALLS = 3;
/** Total calls one turn may run, so a looping model cannot run forever. */
const MAX_TOOL_CALLS_PER_TURN = 200;
/** Consecutive failures that earn an explicit recovery hint. */
const CONSECUTIVE_FAILURE_HINT = 3;

function stableArgsKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableArgsKey).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .toSorted(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableArgsKey(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function summarizeToolArgs(args: Readonly<Record<string, unknown>>): string {
  const summary = stableArgsKey(args);
  return summary.length > 300 ? `${summary.slice(0, 300)}…` : summary;
}

function toolResultFailed(result: string): boolean {
  if (result.startsWith("Error:")) return true;
  const exit = /^exit code: (\d+)/u.exec(result);
  return exit !== null && exit[1] !== "0";
}

function approvalRequestTypeFor(toolName: string): CanonicalRequestType {
  switch (toolName) {
    case "bash":
      return "command_execution_approval";
    case "write":
    case "edit":
    case "apply_patch":
      return "file_change_approval";
    default:
      return "tool_approval";
  }
}

function endpointFromStartOptions(
  providerOptions: ProviderSessionStartInput["providerOptions"],
): EndpointConnection | null {
  const endpoint: CustomEndpointProviderStartOptions | undefined = providerOptions?.customEndpoint;
  const baseUrl = endpoint?.baseUrl?.trim() ?? "";
  if (!baseUrl) {
    return null;
  }
  return {
    name: endpoint?.name?.trim() || baseUrl,
    baseUrl,
    apiKey: endpoint?.apiKey?.trim() ?? "",
    model: endpoint?.model?.trim() ?? "",
  };
}

/** The stored endpoint as the turn loop needs it. */
function endpointFromProvider(endpoint: CustomProvider): EndpointConnection {
  return {
    name: endpoint.name.trim() || endpoint.id,
    baseUrl: endpoint.baseUrl.trim(),
    apiKey: endpoint.apiKey.trim(),
    model: endpoint.model.trim(),
  };
}

const makeCustomEndpointAdapter = Effect.gen(function* () {
  const runtimeEventPubSub = yield* PubSub.unbounded<ProviderRuntimeEvent>();
  const serverSettings = Option.getOrUndefined(yield* Effect.serviceOption(ServerSettingsService));
  const nextEventId = Effect.map(Random.nextUUIDv4, (id) => EventId.makeUnsafe(id));
  const nowIso = Effect.map(DateTime.now, DateTime.formatIso);
  const sessions = new Map<ThreadId, EndpointSession>();

  const offer = (event: ProviderRuntimeEvent) =>
    PubSub.publish(runtimeEventPubSub, event).pipe(Effect.asVoid);

  const stampEvent = <T extends Omit<ProviderRuntimeEvent, "eventId" | "createdAt">>(
    event: T,
  ): Effect.Effect<ProviderRuntimeEvent> =>
    Effect.gen(function* () {
      const eventId = yield* nextEventId;
      const createdAt = yield* nowIso;
      return { ...event, eventId, createdAt } as ProviderRuntimeEvent;
    });

  /**
   * The endpoint's connection as Settings stores it. Server settings are its only
   * authority: the API key never travels from the browser, so a session started
   * without start options still finds its endpoint here.
   */
  const readStoredEndpoint = (
    instanceId: string | undefined,
  ): Effect.Effect<CustomProvider | null> =>
    Effect.gen(function* () {
      if (serverSettings === undefined) return null;
      const endpoints = yield* serverSettings.getSettings.pipe(
        Effect.map((settings) => settings.customProviders),
        Effect.catch(() => Effect.succeed<ReadonlyArray<CustomProvider>>([])),
      );
      return (
        endpoints.find((candidate) => candidate.id === instanceId) ??
        endpoints.find((candidate) => candidate.enabled) ??
        null
      );
    });

  const requireSession = (
    threadId: ThreadId,
  ): Effect.Effect<EndpointSession, ProviderAdapterError> =>
    Effect.gen(function* () {
      const context = sessions.get(threadId);
      if (!context) {
        return yield* new ProviderAdapterSessionNotFoundError({ provider: PROVIDER, threadId });
      }
      return context;
    });

  /**
   * Runs one dispatched turn. Everything it can fail with is reported as the
   * turn's own completion, so the fiber it runs in never fails.
   */
  const runTurn = (input: {
    readonly context: EndpointSession;
    readonly turnId: TurnId;
    readonly prompt: string;
  }): Effect.Effect<void> =>
    Effect.gen(function* () {
      const { context, turnId, prompt } = input;
      const threadId = context.session.threadId;
      const controller = new AbortController();
      context.controller = controller;
      context.activeTurnId = turnId;
      context.messages = [...context.messages, { role: "user", content: prompt }];
      let answer = "";
      // Set once the SDK's own message history arrived; appending the streamed
      // text again would duplicate the assistant message.
      let sdkTranscriptReceived = false;
      const guardrails = { repeats: new Map<string, number>(), failures: 0, total: 0 };

      /** Publishes one approval request and waits for the UI's decision. */
      const askForApproval = async (
        call: CustomProviderToolExecution,
        requestType: CanonicalRequestType,
      ): Promise<ProviderApprovalDecision> => {
        const requestId = RuntimeRequestId.makeUnsafe(crypto.randomUUID());
        const decided = new Promise<ProviderApprovalDecision>((resolve) => {
          context.pendingApprovals.set(requestId, { requestType, resolve });
        });
        await Effect.runPromise(
          offer({
            eventId: EventId.makeUnsafe(crypto.randomUUID()),
            createdAt: new Date().toISOString(),
            provider: PROVIDER,
            threadId,
            turnId,
            requestId,
            type: "request.opened",
            payload: {
              requestType,
              detail: `${call.name}: ${summarizeToolArgs(call.args)}`,
              args: { toolName: call.name, input: call.args },
            },
          } as ProviderRuntimeEvent),
        );
        const decision = await decided;
        context.pendingApprovals.delete(requestId);
        await Effect.runPromise(
          offer({
            eventId: EventId.makeUnsafe(crypto.randomUUID()),
            createdAt: new Date().toISOString(),
            provider: PROVIDER,
            threadId,
            turnId,
            requestId,
            type: "request.resolved",
            payload: { requestType, decision },
          } as ProviderRuntimeEvent),
        );
        return decision;
      };

      /**
       * One executed call: repeat and volume caps first, then the session's
       * approval policy, then the tool itself. A failure is a tool result the
       * model reads, with a recovery hint after repeated failures.
       */
      const runToolCall = async (call: CustomProviderToolExecution): Promise<string> => {
        const signature = `${call.name}:${stableArgsKey(call.args)}`;
        const repeats = guardrails.repeats.get(signature) ?? 0;
        if (repeats >= MAX_IDENTICAL_TOOL_CALLS) {
          return `Error: this exact ${call.name} call already ran ${repeats} times with identical arguments. Stop repeating it and change your approach.`;
        }
        guardrails.repeats.set(signature, repeats + 1);
        guardrails.total += 1;
        if (guardrails.total > MAX_TOOL_CALLS_PER_TURN) {
          return `Error: this turn reached its limit of ${MAX_TOOL_CALLS_PER_TURN} tool calls. Summarize progress and ask the user how to continue.`;
        }

        let approved =
          endpointToolApproval(context.toolHost, call.name) === "never" ||
          context.sessionApprovedTools.has(call.name);
        if (
          endpointToolApproval(context.toolHost, call.name) === "ask" &&
          !context.sessionApprovedTools.has(call.name)
        ) {
          const decision = await askForApproval(call, approvalRequestTypeFor(call.name));
          if (decision === "decline") {
            return "The user declined this tool call. Do not retry it; ask what to do instead.";
          }
          if (decision === "cancel") {
            return "The user cancelled this tool call. Stop and wait for new instructions.";
          }
          if (decision === "acceptForSession") {
            context.sessionApprovedTools.add(call.name);
          }
          approved = true;
        }

        const result = await executeCustomEndpointTool(context.toolHost, {
          name: call.name,
          args: call.args,
          signal: controller.signal,
          approved,
        });
        if (toolResultFailed(result)) {
          guardrails.failures += 1;
          if (guardrails.failures >= CONSECUTIVE_FAILURE_HINT) {
            return `${result}\n\n[guardrail] ${guardrails.failures} consecutive tool failures. Re-read the error and change your approach before retrying.`;
          }
        } else {
          guardrails.failures = 0;
        }
        return result;
      };

      const events = Stream.fromAsyncIterable(
        streamCustomProviderTurn({
          provider: {
            name: context.connection.name,
            baseUrl: context.connection.baseUrl,
            apiKey: context.connection.apiKey,
          },
          model: context.connection.model,
          messages: context.messages,
          tools: customEndpointToolDefinitions(context.toolHost),
          executeTool: runToolCall,
          signal: controller.signal,
        }),
        (cause) =>
          new ProviderAdapterRequestError({
            provider: PROVIDER,
            method: "turns",
            detail: cause instanceof Error ? cause.message : String(cause),
          }),
      );

      const failure = yield* Stream.runForEach(events, (event) =>
        Effect.gen(function* () {
          switch (event.type) {
            case "text-delta": {
              if (event.text.length === 0) return;
              answer += event.text;
              yield* offer(
                (yield* stampEvent({
                  type: "content.delta",
                  provider: PROVIDER,
                  threadId,
                  turnId,
                  payload: { streamKind: "assistant_text", delta: event.text },
                })) as ProviderRuntimeEvent,
              );
              return;
            }
            case "reasoning-delta": {
              if (event.text.length === 0) return;
              yield* offer(
                (yield* stampEvent({
                  type: "content.delta",
                  provider: PROVIDER,
                  threadId,
                  turnId,
                  payload: { streamKind: "reasoning_text", delta: event.text },
                })) as ProviderRuntimeEvent,
              );
              return;
            }
            case "usage": {
              const inputTokens = event.inputTokens ?? 0;
              const outputTokens = event.outputTokens ?? 0;
              context.inputTokens += inputTokens;
              context.outputTokens += outputTokens;
              yield* offer(
                (yield* stampEvent({
                  type: "thread.token-usage.updated",
                  provider: PROVIDER,
                  threadId,
                  turnId,
                  payload: {
                    usage: {
                      usedTokens: context.inputTokens + context.outputTokens,
                      inputTokens: context.inputTokens,
                      outputTokens: context.outputTokens,
                      lastInputTokens: inputTokens,
                      lastOutputTokens: outputTokens,
                    },
                  },
                })) as ProviderRuntimeEvent,
              );
              return;
            }
            case "tool-call": {
              const itemId = RuntimeItemId.makeUnsafe(event.call.id);
              yield* offer(
                (yield* stampEvent({
                  type: "item.started",
                  provider: PROVIDER,
                  threadId,
                  turnId,
                  itemId,
                  payload: {
                    itemType: "dynamic_tool_call",
                    status: "inProgress",
                    title: event.call.name,
                    detail: event.call.arguments,
                  },
                })) as ProviderRuntimeEvent,
              );
              return;
            }
            case "tool-result": {
              const itemId = RuntimeItemId.makeUnsafe(event.result.id);
              yield* offer(
                (yield* stampEvent({
                  type: "item.completed",
                  provider: PROVIDER,
                  threadId,
                  turnId,
                  itemId,
                  payload: {
                    itemType: "dynamic_tool_call",
                    status: event.result.isError === true ? "failed" : "completed",
                    title: event.result.name,
                    detail: event.result.output,
                  },
                })) as ProviderRuntimeEvent,
              );
              return;
            }
            case "messages": {
              // The SDK's history carries this turn's tool calls and results
              // exactly as the model saw them; the prompt is already in the
              // transcript, so append rather than replace.
              context.messages = [...context.messages, ...event.messages];
              sdkTranscriptReceived = true;
              return;
            }
            case "done":
              return;
          }
        }),
      ).pipe(
        Effect.as<ProviderAdapterError | null>(null),
        Effect.catch((error) => Effect.succeed<ProviderAdapterError | null>(error)),
      );

      // A forked turn releases its own ownership, whichever way it ended. An
      // approval still waiting (the stream was aborted around it) is cancelled
      // so its tool promise settles instead of hanging the SDK loop.
      if (context.pendingApprovals.size > 0) {
        for (const pending of context.pendingApprovals.values()) pending.resolve("cancel");
        context.pendingApprovals.clear();
      }
      context.controller = null;
      context.activeTurnId = null;
      const updatedAt = yield* nowIso;
      context.session = {
        ...context.session,
        status: failure === null ? "ready" : context.session.status,
        updatedAt,
      };

      if (failure !== null) {
        yield* offer(
          (yield* stampEvent({
            type: "turn.completed",
            provider: PROVIDER,
            threadId,
            turnId,
            payload: {
              state: controller.signal.aborted ? "interrupted" : "failed",
              errorMessage: failure.message,
            },
          })) as ProviderRuntimeEvent,
        );
        return;
      }

      if (answer.length > 0 && !sdkTranscriptReceived) {
        context.messages = [...context.messages, { role: "assistant", content: answer }];
      }
      yield* offer(
        (yield* stampEvent({
          type: "turn.completed",
          provider: PROVIDER,
          threadId,
          turnId,
          payload: { state: "completed", stopReason: "stop" },
        })) as ProviderRuntimeEvent,
      );
    });

  const startSession = (
    input: ProviderSessionStartInput,
  ): Effect.Effect<ProviderSession, ProviderAdapterError> =>
    Effect.gen(function* () {
      const fromOptions = endpointFromStartOptions(input.providerOptions);
      const stored =
        fromOptions === null ? yield* readStoredEndpoint(input.providerInstanceId) : null;
      const connection = fromOptions ?? (stored === null ? null : endpointFromProvider(stored));
      if (!connection) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "startSession",
          issue: "The endpoint has no base URL configured",
        });
      }
      const model = input.modelSelection?.model?.trim() || connection.model;
      if (!model) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "startSession",
          issue: "The endpoint has no model selected",
        });
      }
      const createdAt = yield* nowIso;
      // A restart always starts a fresh transcript: the endpoint keeps no
      // session of its own, so a resumed cursor has nothing to continue.
      const session: ProviderSession = {
        provider: PROVIDER,
        status: "ready",
        runtimeMode: input.runtimeMode,
        ...(input.cwd ? { cwd: input.cwd } : {}),
        ...(input.providerInstanceId ? { providerInstanceId: input.providerInstanceId } : {}),
        model,
        threadId: input.threadId,
        createdAt,
        updatedAt: createdAt,
      };
      sessions.set(input.threadId, {
        session,
        connection: { ...connection, model },
        messages: [],
        controller: null,
        activeTurnId: null,
        inputTokens: 0,
        outputTokens: 0,
        pendingApprovals: new Map(),
        sessionApprovedTools: new Set(),
        toolHost: {
          cwd: input.cwd ?? "",
          runtimeMode: input.runtimeMode,
          sandboxMode: input.sandboxMode,
          shells: new BackgroundShellRegistry(),
        },
      });
      yield* offer(
        (yield* stampEvent({
          type: "session.started",
          provider: PROVIDER,
          threadId: input.threadId,
          payload: { message: "Endpoint session ready" },
        })) as ProviderRuntimeEvent,
      );
      yield* offer(
        (yield* stampEvent({
          type: "session.state.changed",
          provider: PROVIDER,
          threadId: input.threadId,
          payload: { state: "ready", reason: "Endpoint session ready" },
        })) as ProviderRuntimeEvent,
      );
      return session;
    });

  const sendTurn: ProviderAdapterShape<ProviderAdapterError>["sendTurn"] = (input) =>
    Effect.gen(function* () {
      const context = yield* requireSession(input.threadId);
      if (context.controller !== null) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: "The endpoint is still answering the previous turn",
          reason: "session-busy",
        });
      }
      if ((input.attachments?.length ?? 0) > 0) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: "Custom endpoints do not accept attachments",
        });
      }
      const prompt = input.input?.trim() ?? "";
      if (!prompt) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: "A turn needs a message",
        });
      }
      const selectedModel = input.modelSelection?.model?.trim();
      if (selectedModel && selectedModel !== context.connection.model) {
        context.connection.model = selectedModel;
      }
      const turnId = TurnId.makeUnsafe(crypto.randomUUID());
      const updatedAt = yield* nowIso;
      context.session = {
        ...context.session,
        status: "running",
        activeTurnId: turnId,
        ...(selectedModel ? { model: selectedModel } : {}),
        updatedAt,
      };
      yield* offer(
        (yield* stampEvent({
          type: "turn.started",
          provider: PROVIDER,
          threadId: input.threadId,
          turnId,
          payload: { model: context.connection.model },
        })) as ProviderRuntimeEvent,
      );
      // The stream reports the answer while the dispatch returns its turn id, so
      // a caller can interrupt a turn that is still arriving.
      yield* Effect.forkDetach(runTurn({ context, turnId, prompt }));
      const result: ProviderTurnStartResult = { threadId: input.threadId, turnId };
      return result;
    });

  const interruptTurn: ProviderAdapterShape<ProviderAdapterError>["interruptTurn"] = (threadId) =>
    Effect.sync(() => {
      const context = sessions.get(threadId);
      if (!context) return;
      context.controller?.abort();
      // A tool waiting on the user must settle too, or the SDK loop never ends.
      for (const pending of context.pendingApprovals.values()) pending.resolve("cancel");
      context.pendingApprovals.clear();
    });

  const respondToRequest: ProviderAdapterShape<ProviderAdapterError>["respondToRequest"] = (
    threadId,
    requestId,
    decision,
  ) =>
    Effect.gen(function* () {
      const context = yield* requireSession(threadId);
      const key = RuntimeRequestId.makeUnsafe(requestId);
      const pending = context.pendingApprovals.get(key);
      if (pending === undefined) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "respondToRequest",
          issue: `No approval is pending for ${requestId} in ${threadId}`,
        });
      }
      context.pendingApprovals.delete(key);
      pending.resolve(decision);
    });

  const respondToUserInput: ProviderAdapterShape<ProviderAdapterError>["respondToUserInput"] = (
    threadId,
    requestId,
  ) =>
    Effect.fail(
      new ProviderAdapterValidationError({
        provider: PROVIDER,
        operation: "respondToUserInput",
        issue: `No question is pending for ${requestId} in ${threadId}`,
      }),
    );

  const stopSession: ProviderAdapterShape<ProviderAdapterError>["stopSession"] = (threadId) =>
    Effect.gen(function* () {
      const context = sessions.get(threadId);
      if (!context) return;
      context.controller?.abort();
      for (const pending of context.pendingApprovals.values()) pending.resolve("cancel");
      context.pendingApprovals.clear();
      context.toolHost.shells?.stopAll();
      sessions.delete(threadId);
      yield* offer(
        (yield* stampEvent({
          type: "session.exited",
          provider: PROVIDER,
          threadId,
          payload: { reason: "Stopped", exitKind: "graceful" },
        })) as ProviderRuntimeEvent,
      );
    });

  const listSessions: ProviderAdapterShape<ProviderAdapterError>["listSessions"] = () =>
    Effect.sync(() => [...sessions.values()].map((context) => context.session));

  const hasSession: ProviderAdapterShape<ProviderAdapterError>["hasSession"] = (threadId) =>
    Effect.sync(() => sessions.has(threadId));

  /** A restart-session runtime has no native transcript to read back. */
  const readThread: ProviderAdapterShape<ProviderAdapterError>["readThread"] = (threadId) =>
    Effect.gen(function* () {
      const context = yield* requireSession(threadId);
      return {
        threadId,
        turns: [],
        ...(context.session.cwd ? { cwd: context.session.cwd } : {}),
        ...(context.session.model ? { lastUsedModel: { model: context.session.model } } : {}),
      };
    });

  /** Drops the last turns from the transcript Fhra owns; nothing native rewinds. */
  const rollbackThread: ProviderAdapterShape<ProviderAdapterError>["rollbackThread"] = (
    threadId,
    numTurns,
  ) =>
    Effect.gen(function* () {
      const context = yield* requireSession(threadId);
      const keptTurns = Math.max(0, numTurns);
      const kept: UniversalToolCallingMessage[] = [];
      let seen = 0;
      for (const message of context.messages) {
        if (message.role === "user") {
          seen += 1;
        }
        if (seen >= keptTurns) {
          kept.push(message);
        }
      }
      context.messages = kept;
      return yield* readThread(threadId);
    });

  const stopAll: ProviderAdapterShape<ProviderAdapterError>["stopAll"] = () =>
    Effect.sync(() => {
      for (const context of sessions.values()) {
        context.controller?.abort();
        for (const pending of context.pendingApprovals.values()) pending.resolve("cancel");
        context.pendingApprovals.clear();
        context.toolHost.shells?.stopAll();
      }
      sessions.clear();
    });

  /**
   * The endpoint's catalog is what Settings last fetched for it, so the picker
   * offers models without a network round trip and an offline endpoint keeps the
   * models it reported before.
   */
  const listModels: NonNullable<ProviderAdapterShape<ProviderAdapterError>["listModels"]> = (
    input,
  ) =>
    Effect.gen(function* () {
      const endpoints =
        serverSettings === undefined
          ? null
          : yield* serverSettings.getSettings.pipe(
              Effect.map((value) => value.customProviders),
              Effect.catch(() => Effect.succeed(null)),
            );
      const endpoint =
        endpoints?.find((candidate) => candidate.id === input.instanceId) ??
        endpoints?.find((candidate) => candidate.enabled);
      if (!endpoint) {
        return { models: [], source: "custom-providers" };
      }
      return {
        models: endpoint.models.map((model) => ({
          slug: model.id,
          name: model.name?.trim() || model.id,
          upstreamProviderId: endpoint.id,
          upstreamProviderName: endpoint.name,
        })),
        source: "custom-providers",
      };
    });

  const adapter: CustomEndpointAdapterShape = {
    provider: PROVIDER,
    capabilities: {
      sessionModelSwitch: "in-session",
      conversationRollback: "restart-session",
      supportsRuntimeModelList: true,
    },
    startSession,
    sendTurn,
    interruptTurn,
    respondToRequest,
    respondToUserInput,
    stopSession,
    listSessions,
    hasSession,
    readThread,
    rollbackThread,
    stopAll,
    streamEvents: Stream.fromPubSub(runtimeEventPubSub),
    listModels,
  };

  return adapter;
});

export const CustomEndpointAdapterLive = Layer.effect(
  CustomEndpointAdapter,
  makeCustomEndpointAdapter,
);
