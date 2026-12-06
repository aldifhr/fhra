// FILE: useTranscodedImageSource.ts
// Purpose: Give a local preview URL for HEIC/HEIF/TIFF a blob URL Chromium can decode,
//          so the existing `<img>` preview surfaces can show those files.
// Layer: Web hook
// Exports: useTranscodedImageSource
// Depends on: `~/lib/imageTranscode` for the format check and decode, on
//             `~/lib/wsHttpUrl` for the authorized fetch (workspace grants and the
//             remote desktop frame both stay inside it), and on
//             `./useExecutionImageSource` for the bounded image read.

import { useEffect, useState } from "react";

import { transcodeImageBlobToPng, transcodedImageExtensionOf } from "~/lib/imageTranscode";
import { fetchExecutionImageResourceUrl } from "~/lib/wsHttpUrl";

import { readExecutionImageBlob } from "./useExecutionImageSource";

export interface TranscodedImageSource {
  /** `undefined` while a transcoded preview is still decoding; the URL keeps its grant. */
  source: string | undefined;
  error: boolean;
}

/**
 * Formats Chromium cannot decode keep their preview URL until the bytes are decoded,
 * so callers must treat the returned source as the only source: passing the original
 * URL to an `<img>` would show a broken image instead of the loading skeleton.
 */
export function useTranscodedImageSource(input: {
  source: string;
  /** The path, used only to detect the format; the URL keeps its opaque query. */
  filePath: string | null | undefined;
  /** Changes when the preview reloads, so a reload decodes the file again. */
  reloadKey?: string | number | undefined;
}): TranscodedImageSource {
  const extension = transcodedImageExtensionOf(input.filePath);
  const identity = `${input.source}\0${input.reloadKey ?? ""}`;
  const [transcoded, setTranscoded] = useState<{
    identity: string;
    url?: string | undefined;
    error?: boolean | undefined;
  }>({ identity: "" });

  useEffect(() => {
    if (extension === null) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    const settle = (next: { url?: string; error?: boolean }) => {
      if (controller.signal.aborted) return;
      setTranscoded({ identity, ...next });
    };
    void fetchExecutionImageResourceUrl(input.source, { signal: controller.signal })
      .then((response) => readExecutionImageBlob(response, controller.signal))
      .then((blob) => transcodeImageBlobToPng(blob, extension))
      .then((png) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(png);
        settle({ url: objectUrl });
      })
      .catch(() => settle({ error: true }));
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [extension, identity, input.source]);

  if (extension === null) {
    return { source: input.source, error: false };
  }
  return transcoded.identity === identity
    ? { source: transcoded.url, error: transcoded.error === true }
    : { source: undefined, error: false };
}
