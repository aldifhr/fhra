// FILE: useOfficeDocumentMarkdown.ts
// Purpose: Load a local Word, Excel or PowerPoint preview and export its text, so
//          the file panel can show an Office document without a plugin or a
//          download round trip.
// Layer: Web hook
// Exports: useOfficeDocumentMarkdown
// Depends on: `~/lib/officeDocumentMarkdown` for the export, `~/lib/previewResponseBytes`
//             for the bounded read, and `~/lib/wsHttpUrl` for the authorized fetch
//             (workspace grants and the remote desktop frame both stay inside it).

import {
  isSupportedLocalDocumentMimeType,
  isSupportedLocalDocumentPath,
  lowerCaseExtensionOf,
} from "@fhra/shared/localPreviewFiles";
import { useEffect, useState } from "react";

import { exportOfficeDocumentMarkdown } from "~/lib/officeDocumentMarkdown";
import { readPreviewResponseBytes } from "~/lib/previewResponseBytes";
import { fetchExecutionImageResourceUrl } from "~/lib/wsHttpUrl";

export type OfficeDocumentMarkdownStatus = "loading" | "ready" | "error";

export interface OfficeDocumentMarkdown {
  /** The document's text, available once `status` is `ready`. */
  markdown: string | null;
  status: OfficeDocumentMarkdownStatus;
}

/**
 * `source` keeps its opaque grant query: this hook only reads it, so a stale
 * grant fails the preview instead of silently showing another file's text.
 */
export function useOfficeDocumentMarkdown(input: {
  source: string;
  /** The path, used only to pick the exporter; the URL keeps its own query. */
  filePath: string | null | undefined;
  /** Changes when the preview reloads, so a reload exports the file again. */
  reloadKey?: string | number | undefined;
}): OfficeDocumentMarkdown {
  const extension =
    input.filePath && isSupportedLocalDocumentPath(input.filePath)
      ? lowerCaseExtensionOf(input.filePath)
      : null;
  const identity = `${input.source}\0${input.reloadKey ?? ""}`;
  const [exported, setExported] = useState<{
    identity: string;
    markdown?: string | undefined;
    error?: boolean | undefined;
  }>({ identity: "" });

  useEffect(() => {
    if (extension === null) return;
    const controller = new AbortController();
    const settle = (next: { markdown?: string; error?: boolean }) => {
      if (controller.signal.aborted) return;
      setExported({ identity, ...next });
    };
    void fetchExecutionImageResourceUrl(input.source, { signal: controller.signal })
      .then((response) =>
        readPreviewResponseBytes({
          response,
          signal: controller.signal,
          accepts: isSupportedLocalDocumentMimeType,
          notAcceptedMessage: "This resource is not a document preview.",
        }),
      )
      .then(async (blob) =>
        exportOfficeDocumentMarkdown({
          bytes: new Uint8Array(await blob.arrayBuffer()),
          extension,
        }),
      )
      .then((markdown) => settle({ markdown }))
      .catch(() => settle({ error: true }));
    return () => {
      controller.abort();
    };
  }, [extension, identity, input.source]);

  if (extension === null) {
    return { markdown: null, status: "error" };
  }
  if (exported.identity !== identity) {
    return { markdown: null, status: "loading" };
  }
  if (exported.error === true) {
    return { markdown: null, status: "error" };
  }
  return exported.markdown === undefined
    ? { markdown: null, status: "loading" }
    : { markdown: exported.markdown, status: "ready" };
}
