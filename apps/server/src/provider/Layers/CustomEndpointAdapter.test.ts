// FILE: CustomEndpointAdapter.test.ts
// Purpose: Verifies the in-process endpoint adapter: it starts a session from the
//          endpoint's start options, streams one turn's answer into runtime events,
//          keeps the transcript Fhra owns, and reports a failed turn.
// Layer: Server provider tests
// Exports: Vitest suites for CustomEndpointAdapter.ts

import { ThreadId, TurnId, type ProviderRuntimeEvent } from "@fhra/contracts";
import { Deferred, Effect, Exit, Layer, Scope, ServiceMap, Stream } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ServerSettingsService } from "../../serverSettings.ts";
import type { ProviderAdapterShape } from "../Services/ProviderAdapter.ts";
import { CustomEndpointAdapter } from "../Services/CustomEndpointAdapter.ts";
import { CustomEndpointAdapterLive } from "./CustomEndpointAdapter.ts";
import type { CustomProvider } from "@fhra/contracts";

const encoder = new TextEncoder();

function completionChunk(payload: Record<string, unknown>): string {
  return `data: ${JSON.stringify({
    id: "chatcmpl_1",
    object: "chat.completion.chunk",
    created: 0,
    model: "faray",
    ...payload,
  })}\n\n`;
}

const DONE = "data: [DONE]\n\n";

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

function textResponse(text: string): Response {
  return sseResponse([
    completionChunk({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] }),
    completionChunk({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }),
    DONE,
  ]);
}

const threadId = ThreadId.makeUnsafe("thread-endpoint");

function storedEndpoint(overrides: Partial<CustomProvider> = {}): CustomProvider {
  return {
    id: "custom-endpoint",
    name: "9router",
    baseUrl: "http://127.0.0.1:20128/v1",
    apiKey: "",
    model: "faray",
    models: [{ id: "faray", name: "Faray" }],
    enabled: true,
    allowInsecureHttp: true,
    ...overrides,
  };
}

/** Builds the adapter in its own scope and runs one test body against it. */
function withAdapter<A>(
  run: (adapter: ProviderAdapterShape<unknown>) => Effect.Effect<A, unknown>,
  options: { readonly customProviders?: ReadonlyArray<CustomProvider> } = {},
): Promise<A> {
  const layer = CustomEndpointAdapterLive.pipe(
    Layer.provide(
      ServerSettingsService.layerTest({ customProviders: options.customProviders ?? [] }),
    ),
  );
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const scope = yield* Scope.make();
        yield* Effect.addFinalizer(() => Scope.close(scope, Exit.void));
        const context = yield* Layer.buildWithScope(layer, scope);
        const adapter = ServiceMap.get(
          context,
          CustomEndpointAdapter,
        ) as ProviderAdapterShape<unknown>;
        return yield* run(adapter);
      }),
    ),
  );
}

/** Collects the events of one turn, resolving once the turn has completed. */
function collectTurn(
  adapter: ProviderAdapterShape<unknown>,
  run: Effect.Effect<unknown, unknown>,
): Effect.Effect<ReadonlyArray<ProviderRuntimeEvent>, unknown> {
  return Effect.gen(function* () {
    const completed = yield* Deferred.make<ReadonlyArray<ProviderRuntimeEvent>>();
    const collected: ProviderRuntimeEvent[] = [];
    yield* Stream.runForEach(adapter.streamEvents, (event) =>
      Effect.sync(() => {
        collected.push(event);
        if (event.type === "turn.completed") {
          Deferred.doneUnsafe(completed, Effect.succeed([...collected]));
        }
      }),
    ).pipe(Effect.forkScoped);
    // Let the subscription attach before the turn can publish its first event.
    yield* Effect.yieldNow;
    yield* run;
    return yield* Deferred.await(completed);
  }).pipe(Effect.scoped);
}

function startInput(model = "faray") {
  return {
    threadId,
    runtimeMode: "full-access" as const,
    providerInstanceId: "custom-endpoint",
    providerOptions: {
      customEndpoint: {
        name: "9router",
        baseUrl: "http://127.0.0.1:20128/v1",
        apiKey: "",
        model,
      },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CustomEndpointAdapter sessions", () => {
  it("refuses to start without a base URL", async () => {
    await withAdapter((adapter) =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          adapter.startSession({
            threadId,
            runtimeMode: "full-access",
            providerOptions: { customEndpoint: { baseUrl: "", model: "faray" } },
          }),
        );
        expect(exit._tag).toBe("Failure");
        expect(String(exit)).toContain("base URL");
      }),
    );
  });

  it("refuses to start without a model", async () => {
    await withAdapter((adapter) =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          adapter.startSession({
            threadId,
            runtimeMode: "full-access",
            providerOptions: { customEndpoint: { baseUrl: "http://127.0.0.1:20128/v1" } },
          }),
        );
        expect(exit._tag).toBe("Failure");
        expect(String(exit)).toContain("model");
      }),
    );
  });

  it("starts a session with the endpoint's model", async () => {
    await withAdapter((adapter) =>
      Effect.gen(function* () {
        const session = yield* adapter.startSession(startInput());
        expect(session).toMatchObject({
          provider: "customEndpoint",
          providerInstanceId: "custom-endpoint",
          model: "faray",
          status: "ready",
        });
        expect(yield* adapter.hasSession(threadId)).toBe(true);
        yield* adapter.stopSession(threadId);
        expect(yield* adapter.hasSession(threadId)).toBe(false);
      }),
    );
  });
});

describe("CustomEndpointAdapter endpoint resolution", () => {
  it("starts from the endpoint Settings stores when no start options arrive", async () => {
    await withAdapter(
      (adapter) =>
        Effect.gen(function* () {
          const session = yield* adapter.startSession({
            threadId,
            runtimeMode: "full-access",
            providerInstanceId: "custom-endpoint",
            modelSelection: {
              provider: "customEndpoint",
              instanceId: "custom-endpoint",
              model: "faray",
            },
          });
          expect(session).toMatchObject({
            provider: "customEndpoint",
            providerInstanceId: "custom-endpoint",
            model: "faray",
          });
        }),
      { customProviders: [storedEndpoint()] },
    );
  });

  it("refuses an endpoint Settings does not have", async () => {
    await withAdapter((adapter) =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          adapter.startSession({
            threadId,
            runtimeMode: "full-access",
            providerInstanceId: "custom-missing",
            modelSelection: {
              provider: "customEndpoint",
              instanceId: "custom-missing",
              model: "faray",
            },
          }),
        );
        expect(exit._tag).toBe("Failure");
      }),
    );
  });
});

describe("CustomEndpointAdapter turns", () => {
  it("streams the endpoint's answer into the turn", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => textResponse("Hello from 9router")),
    );

    await withAdapter((adapter) =>
      Effect.gen(function* () {
        yield* adapter.startSession(startInput());
        const events = yield* collectTurn(
          adapter,
          adapter.sendTurn({ threadId, input: "hi" }).pipe(Effect.asVoid),
        );

        expect(events.filter((event) => event.type === "content.delta")).toMatchObject([
          { payload: { streamKind: "assistant_text", delta: "Hello from 9router" } },
        ]);
        expect(events.at(-1)).toMatchObject({
          type: "turn.completed",
          payload: { state: "completed" },
        });
      }),
    );
  });

  it("keeps the transcript Fhra owns for the next turn", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return textResponse(bodies.length === 1 ? "first answer" : "second answer");
      }),
    );

    await withAdapter((adapter) =>
      Effect.gen(function* () {
        yield* adapter.startSession(startInput());
        yield* collectTurn(
          adapter,
          adapter.sendTurn({ threadId, input: "first" }).pipe(Effect.asVoid),
        );
        yield* collectTurn(
          adapter,
          adapter.sendTurn({ threadId, input: "second" }).pipe(Effect.asVoid),
        );

        expect(bodies).toHaveLength(2);
        expect(bodies[1]?.messages).toMatchObject([
          { role: "user", content: "first" },
          { role: "assistant", content: "first answer" },
          { role: "user", content: "second" },
        ]);
      }),
    );
  });

  it("reports an interrupted turn as interrupted", async () => {
    // The endpoint answers only once its request is cancelled, so the turn is
    // still running when the interrupt lands.
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (_url: string | URL | Request, init?: RequestInit) =>
          await new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            if (signal?.aborted) {
              reject(new Error("The endpoint turn was cancelled."));
              return;
            }
            signal?.addEventListener("abort", () =>
              reject(new Error("The endpoint turn was cancelled.")),
            );
          }),
      ),
    );

    await withAdapter((adapter) =>
      Effect.gen(function* () {
        yield* adapter.startSession(startInput());
        const events = yield* collectTurn(
          adapter,
          Effect.gen(function* () {
            const turn = yield* adapter.sendTurn({ threadId, input: "hi" });
            yield* Effect.sleep("10 millis");
            yield* adapter.interruptTurn(threadId, TurnId.makeUnsafe(String(turn.turnId)));
          }),
        );

        const completion = events.at(-1);
        expect(completion?.type).toBe("turn.completed");
        expect(completion?.type === "turn.completed" ? completion.payload.state : null).toBe(
          "interrupted",
        );
      }),
    );
  });
});
