import { PROVIDER_SEND_TURN_MAX_IMAGE_BYTES } from "@fhra/contracts";
import { describe, expect, it, vi } from "vitest";

import { readPreviewResponseBytes } from "./previewResponseBytes";

const acceptsDocuments = (mimeType: string) =>
  mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("bounded preview reads", () => {
  it("keeps the exact bytes and MIME of an accepted preview", async () => {
    const bytes = new Uint8Array([80, 75, 3, 4]);
    const preview = await readPreviewResponseBytes({
      response: new Response(bytes, {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document; charset=binary",
        },
      }),
      signal: new AbortController().signal,
      accepts: acceptsDocuments,
      notAcceptedMessage: "This resource is not a document preview.",
    });
    expect(preview.type).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(new Uint8Array(await preview.arrayBuffer())).toEqual(bytes);
  });

  it.each([
    { status: 404, type: "application/pdf" },
    { status: 200, type: "text/html" },
    { status: 200, type: "image/png" },
  ])("cancels a rejected preview without reading the body (%j)", async ({ status, type }) => {
    const cancel = vi.fn();
    const stream = new ReadableStream({ cancel });
    const read = readPreviewResponseBytes({
      response: new Response(stream, { status, headers: { "Content-Type": type } }),
      signal: new AbortController().signal,
      accepts: acceptsDocuments,
      notAcceptedMessage: "This resource is not a document preview.",
    });
    await expect(read).rejects.toThrow();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("refuses a declared size above the byte cap", async () => {
    await expect(
      readPreviewResponseBytes({
        response: new Response(new Uint8Array([1]), {
          headers: {
            "Content-Type":
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "Content-Length": String(PROVIDER_SEND_TURN_MAX_IMAGE_BYTES + 1),
          },
        }),
        signal: new AbortController().signal,
        accepts: acceptsDocuments,
        notAcceptedMessage: "This resource is not a document preview.",
      }),
    ).rejects.toThrow("permitted size");
  });

  it("stops a stream that grows past the cap even with a misleading Content-Length", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(PROVIDER_SEND_TURN_MAX_IMAGE_BYTES));
        controller.enqueue(new Uint8Array([1]));
      },
      cancel,
    });
    await expect(
      readPreviewResponseBytes({
        response: new Response(stream, {
          headers: {
            "Content-Type":
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "Content-Length": "1",
          },
        }),
        signal: new AbortController().signal,
        accepts: acceptsDocuments,
        notAcceptedMessage: "This resource is not a document preview.",
      }),
    ).rejects.toThrow("permitted size");
    expect(cancel).toHaveBeenCalledOnce();
  });
});
