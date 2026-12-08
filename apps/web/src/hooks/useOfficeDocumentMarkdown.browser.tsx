import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { exportOfficeDocumentMarkdown } from "~/lib/officeDocumentMarkdown";
import { fetchExecutionImageResourceUrl } from "~/lib/wsHttpUrl";

import { useOfficeDocumentMarkdown } from "./useOfficeDocumentMarkdown";

vi.mock("~/lib/wsHttpUrl", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/wsHttpUrl")>()),
  fetchExecutionImageResourceUrl: vi.fn(),
}));

vi.mock("~/lib/officeDocumentMarkdown", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/officeDocumentMarkdown")>()),
  exportOfficeDocumentMarkdown: vi.fn(),
}));

const documentResponse = () =>
  new Response(new Uint8Array([80, 75, 3, 4]), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document; charset=binary",
    },
  });

function Preview({ filePath, source }: { filePath: string; source?: string }) {
  const preview = useOfficeDocumentMarkdown({
    source: source ?? "/api/local-image?path=docs/report.docx&grant=abc",
    filePath,
  });
  return (
    <div data-status={preview.status} data-markdown={preview.markdown ?? ""}>
      {preview.markdown ?? ""}
    </div>
  );
}

const status = () =>
  window.document.querySelector("[data-status]")?.getAttribute("data-status") ?? null;

beforeEach(() => {
  vi.mocked(fetchExecutionImageResourceUrl).mockReset();
  vi.mocked(exportOfficeDocumentMarkdown).mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("exports an Office document preview through the authorized fetch", async () => {
  vi.mocked(fetchExecutionImageResourceUrl).mockImplementation(async () => documentResponse());
  vi.mocked(exportOfficeDocumentMarkdown).mockImplementation(async () => "# Report\n\nBody");
  const screen = await render(<Preview filePath="docs/report.docx" />);
  try {
    await vi.waitFor(() => expect(status()).toBe("ready"));
    expect(window.document.querySelector("[data-status]")?.textContent).toContain("# Report");
    expect(fetchExecutionImageResourceUrl).toHaveBeenCalledWith(
      "/api/local-image?path=docs/report.docx&grant=abc",
      expect.anything(),
    );
    expect(exportOfficeDocumentMarkdown).toHaveBeenCalledWith({
      bytes: expect.any(Uint8Array),
      extension: ".docx",
    });
  } finally {
    await screen.unmount();
  }
});

it("refuses a document served under another MIME type", async () => {
  vi.mocked(fetchExecutionImageResourceUrl).mockImplementation(
    async () =>
      new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "text/html" } }),
  );
  const screen = await render(<Preview filePath="docs/report.xlsx" />);
  try {
    await vi.waitFor(() => expect(status()).toBe("error"));
    expect(exportOfficeDocumentMarkdown).not.toHaveBeenCalled();
  } finally {
    await screen.unmount();
  }
});

it("reports a failed export as an error instead of an empty document", async () => {
  vi.mocked(fetchExecutionImageResourceUrl).mockImplementation(async () => documentResponse());
  vi.mocked(exportOfficeDocumentMarkdown).mockRejectedValue(new Error("Unreadable package"));
  const screen = await render(<Preview filePath="slides/deck.pptx" />);
  try {
    await vi.waitFor(() => expect(status()).toBe("error"));
    expect(window.document.querySelector("[data-status]")?.textContent).toBe("");
  } finally {
    await screen.unmount();
  }
});

it("leaves a path without a document format on the error state", async () => {
  const screen = await render(<Preview filePath="notes.txt" />);
  try {
    expect(status()).toBe("error");
    expect(fetchExecutionImageResourceUrl).not.toHaveBeenCalled();
  } finally {
    await screen.unmount();
  }
});
