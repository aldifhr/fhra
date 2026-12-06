// FILE: OfficeDocumentPreview.tsx
// Purpose: In-panel preview for Word, Excel and PowerPoint files. No browser renders
//          an Office package, so the document's text is exported and shown with the
//          same document typography the markdown preview uses; formatting and page
//          layout are not reproduced, and the download control keeps the original.
// Layer: Web chat/editor file-preview component
// Exports: OfficeDocumentPreview

import { useEffect } from "react";

import { useTranslation } from "~/i18n";

import { basenameOfPath } from "~/file-icons";
import { useOfficeDocumentMarkdown } from "~/hooks/useOfficeDocumentMarkdown";
import { Loader2Icon, TriangleAlertIcon } from "~/lib/icons";
import { buildLocalImageUrl } from "~/lib/localImageUrls";
import { cn } from "~/lib/utils";
import ChatMarkdown from "./ChatMarkdown";
import { LocalImageErrorCard, useLocalImageDownloadClick } from "./LocalImagePreview";

export function OfficeDocumentPreview(props: {
  /** Workspace-relative path of the document, or an allowlisted absolute path. */
  filePath: string;
  cwd: string | null | undefined;
  previewGrant?: string | null | undefined;
  cacheKey?: string | number | undefined;
  className?: string;
  onPreviewReady?: (() => void) | undefined;
  onPreviewError?: (() => void) | undefined;
}) {
  const { t } = useTranslation();

  const previewUrl = buildLocalImageUrl({
    src: props.filePath,
    cwd: props.cwd ?? undefined,
    grant: props.previewGrant,
    cacheKey: props.cacheKey,
  });
  const downloadUrl = buildLocalImageUrl({
    src: props.filePath,
    cwd: props.cwd ?? undefined,
    grant: props.previewGrant,
    download: true,
  });
  const document = useOfficeDocumentMarkdown({
    source: previewUrl,
    filePath: props.filePath,
    reloadKey: props.cacheKey,
  });
  const downloadName = basenameOfPath(props.filePath);
  const handleDownloadClick = useLocalImageDownloadClick({ downloadUrl, downloadName });

  const { onPreviewReady, onPreviewError } = props;
  useEffect(() => {
    if (document.status === "ready") {
      onPreviewReady?.();
    } else if (document.status === "error") {
      onPreviewError?.();
    }
  }, [document.status, onPreviewError, onPreviewReady]);

  if (document.status === "error") {
    return (
      <div className={cn("flex min-h-0 flex-1 flex-col", props.className)}>
        <LocalImageErrorCard
          downloadUrl={downloadUrl}
          downloadName={downloadName}
          onDownloadClick={handleDownloadClick}
          title={t("common:document_couldNotOpen")}
          subtitle={t("common:document_theFileMayBeUnsupported")}
          downloadAriaLabel={t("common:document_downloadDocument")}
        />
      </div>
    );
  }

  if (document.markdown === null) {
    return (
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col items-center justify-center gap-2",
          props.className,
        )}
        role="status"
      >
        <Loader2Icon className="size-4 animate-spin opacity-60" aria-hidden="true" />
        <p className="text-ui-sm text-muted-foreground">{t("common:document_loadingDocument")}</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "office-document-preview editor-file-viewer min-h-0 flex-1 overflow-auto",
        props.className,
      )}
      data-status={document.status}
    >
      <div className="editor-markdown-preview">
        <ChatMarkdown
          text={document.markdown}
          cwd={props.cwd ?? undefined}
          isStreaming={false}
          className="editor-markdown-preview__body text-ui leading-relaxed"
        />
      </div>
      <p className="office-document-preview__fidelity text-ui-sm text-muted-foreground">
        <TriangleAlertIcon className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
        <span>{t("common:document_textOnlyPreview")}</span>
      </p>
    </div>
  );
}
