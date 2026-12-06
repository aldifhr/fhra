// FILE: previewResponseBytes.ts
// Purpose: Read a preview response into a Blob with the size and MIME guards every
//          local preview surface shares, so a workspace path handed to a preview
//          can never stream unbounded bytes or an unrelated resource type.
// Layer: Web utility (browser-only)
// Exports: readPreviewResponseBytes
// Notes: Image previews keep their own wording (`readExecutionImageBlob`); document
//        previews pass their MIME rules so an `.docx` served as HTML is refused
//        before any decoder sees it.

import { PROVIDER_SEND_TURN_MAX_IMAGE_BYTES } from "@fhra/contracts";

/** Preview endpoints can stream workspace files, so bound bytes before decoding. */
export async function readPreviewResponseBytes(input: {
  readonly response: Response;
  readonly signal: AbortSignal;
  /** Whether this preview decodes the response's MIME type. */
  readonly accepts: (mimeType: string) => boolean;
  /** Reported when the response is not an accepted preview resource. */
  readonly notAcceptedMessage: string;
}): Promise<Blob> {
  const { response, signal } = input;
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Could not load this preview.");
  }
  const mimeType = response.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (!mimeType || !input.accepts(mimeType)) {
    await response.body?.cancel();
    throw new Error(input.notAcceptedMessage);
  }
  const declaredSize = response.headers.get("Content-Length");
  if (declaredSize && Number(declaredSize) > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) {
    await response.body?.cancel();
    throw new Error("This preview exceeds the permitted size.");
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = response.body?.getReader();
  let size = 0;
  let completed = false;
  if (reader) {
    try {
      while (true) {
        signal.throwIfAborted();
        const { done, value } = await reader.read();
        if (done) {
          completed = true;
          break;
        }
        size += value.byteLength;
        if (size > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) {
          await reader.cancel();
          throw new Error("This preview exceeds the permitted size.");
        }
        chunks.push(new Uint8Array(value));
      }
    } finally {
      if (!completed) await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }
  signal.throwIfAborted();
  return new Blob(chunks, { type: mimeType });
}
