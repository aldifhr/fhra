// FILE: wsCanvasRpc.test.ts
// Purpose: Every `canvas.*` RPC and the canvas event stream are served (the canvas has no plan gate).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { type CanvasStreamEvent, WS_METHODS, WsRpcError } from "@fhra/contracts";
import { Effect, Schema, Stream } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import { makeCanvasRpcHandlers } from "./wsCanvasRpc";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function setup() {
  const stateDir = await mkdtemp(path.join(tmpdir(), "fhra-canvas-rpc-"));
  directories.push(stateDir);
  const handlers = makeCanvasRpcHandlers({
    stateDir,
    projectExists: () => Effect.succeed(true),
    guardEventStream: (_clientId, stream) => stream,
    toRpcError: (cause, fallbackMessage) =>
      Schema.is(WsRpcError)(cause) ? cause : new WsRpcError({ message: fallbackMessage }),
  });
  return { stateDir, handlers };
}

describe("canvas RPCs", () => {
  it("cover exactly the canvas.* methods", async () => {
    const { handlers } = await setup();
    const canvasMethods = Object.values(WS_METHODS).filter((method) =>
      method.startsWith("canvas."),
    );
    expect(Object.keys(handlers).toSorted()).toEqual(canvasMethods.toSorted());
  });

  it("serve the library and its event stream", async () => {
    const { handlers } = await setup();
    await Effect.runPromise(handlers[WS_METHODS.canvasCreate]({ id: "work", title: "Work" }));
    const listed = await Effect.runPromise(handlers[WS_METHODS.canvasList]({}));
    expect(listed.works.map((work) => work.id)).toEqual(["work"]);

    await Effect.runPromise(handlers[WS_METHODS.canvasDelete]({ workId: "work" }));
    expect((await Effect.runPromise(handlers[WS_METHODS.canvasList]({}))).works).toEqual([]);

    const events = await Effect.runPromise(
      Stream.runCollect(
        Stream.take(
          handlers[WS_METHODS.subscribeCanvasEvents](undefined, {
            clientId: 1,
          }) as Stream.Stream<CanvasStreamEvent>,
          1,
        ),
      ),
    );
    expect([...events]).toEqual([{ type: "changed" }]);
  });
});
