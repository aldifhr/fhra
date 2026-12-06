// FILE: officeDocumentMarkdown.ts
// Purpose: Export a local Word, Excel or PowerPoint package as Markdown so the file
//          preview can show its text, headings, tables and lists; no browser renders
//          an Office document on its own.
// Layer: Web utility (browser-only)
// Exports: exportOfficeDocumentMarkdown
// Depends on: the `@betteroffice` exporters, imported only for the format the
//             preview actually opened, so each viewer stays in its own chunk.
// Notes: The export keeps document text, not page geometry: Word pagination,
//        typography and layout do not survive, and spreadsheets arrive as Markdown
//        tables with hidden sheets and names left out of the default scope.

/** Decode one Office package's bytes into Markdown, or throw when it has no text. */
export async function exportOfficeDocumentMarkdown(input: {
  readonly bytes: Uint8Array;
  /** Lower-cased extension with its leading dot, as the preview path carries it. */
  readonly extension: string;
}): Promise<string> {
  const bytes = input.bytes as Uint8Array<ArrayBuffer>;
  if (input.extension === ".docx") {
    const { exportDocxMarkdown } = await import("@betteroffice/docx");
    // Accepted revisions read as the document does once its tracked changes are
    // resolved, which is what a reader reviewing the file expects to see.
    const { markdown } = await exportDocxMarkdown(bytes, { revisionView: "accepted" });
    return markdown;
  }
  if (input.extension === ".xlsx") {
    const { exportXlsxMarkdown, initWasm } = await import("@betteroffice/xlsx");
    await initWasm();
    const { markdown } = await exportXlsxMarkdown(bytes);
    return markdown;
  }
  if (input.extension === ".pptx") {
    const { exportPptxMarkdown, initWasm } = await import("@betteroffice/pptx");
    await initWasm();
    const { markdown } = await exportPptxMarkdown(bytes);
    return markdown;
  }
  throw new Error("This file format has no document preview.");
}
