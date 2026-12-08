import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { transcodeImageBlobToPng } from "~/lib/imageTranscode";
import { fetchExecutionImageResourceUrl } from "~/lib/wsHttpUrl";

import { useTranscodedImageSource } from "./useTranscodedImageSource";

vi.mock("~/lib/wsHttpUrl", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/wsHttpUrl")>()),
  fetchExecutionImageResourceUrl: vi.fn(),
}));

vi.mock("~/lib/imageTranscode", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/imageTranscode")>()),
  transcodeImageBlobToPng: vi.fn(),
}));

const canvas = new OffscreenCanvas(8, 6);
canvas.getContext("2d")!.fillRect(0, 0, 8, 6);
const png = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
const heicResponse = () => new Response(png.slice(), { headers: { "Content-Type": "image/heic" } });

function Preview({ filePath, source }: { filePath: string; source?: string }) {
  const { source: imageSource, error } = useTranscodedImageSource({
    source: source ?? "/api/local-image?path=photo.heic&grant=abc",
    filePath,
  });
  return error ? (
    <div role="alert">Image failed</div>
  ) : (
    <img
      src={imageSource}
      alt="Transcoded preview"
      data-status={imageSource ? "ready" : "loading"}
    />
  );
}

beforeEach(() => {
  vi.mocked(fetchExecutionImageResourceUrl).mockReset();
  vi.mocked(transcodeImageBlobToPng).mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("transcodes a HEIC preview through the authorized fetch before showing it", async () => {
  vi.mocked(fetchExecutionImageResourceUrl).mockImplementation(async () => heicResponse());
  vi.mocked(transcodeImageBlobToPng).mockImplementation(async () => new Blob([png]));
  const screen = await render(<Preview filePath="Photos/IMG_0001.heic" />);
  try {
    await vi.waitFor(() => expect(document.querySelector("img")?.naturalWidth).toBe(8));
    expect(fetchExecutionImageResourceUrl).toHaveBeenCalledWith(
      "/api/local-image?path=photo.heic&grant=abc",
      expect.anything(),
    );
    expect(transcodeImageBlobToPng).toHaveBeenCalledWith(expect.any(Blob), ".heic");
    expect(document.querySelector("img")?.src).toMatch(/^blob:/);
  } finally {
    await screen.unmount();
  }
});

it("shows a decodable path without fetching or transcoding it", async () => {
  const source = URL.createObjectURL(new Blob([png], { type: "image/png" }));
  const screen = await render(<Preview filePath="photos/holiday.png" source={source} />);
  try {
    await vi.waitFor(() => expect(document.querySelector("img")?.naturalWidth).toBe(8));
    expect(document.querySelector("img")?.src).toBe(source);
    expect(fetchExecutionImageResourceUrl).not.toHaveBeenCalled();
    expect(transcodeImageBlobToPng).not.toHaveBeenCalled();
  } finally {
    await screen.unmount();
    URL.revokeObjectURL(source);
  }
});

it("reports a failed transcode as a preview error instead of a broken image", async () => {
  vi.mocked(fetchExecutionImageResourceUrl).mockImplementation(async () => heicResponse());
  vi.mocked(transcodeImageBlobToPng).mockRejectedValue(new Error("Unsupported HEIC"));
  const screen = await render(<Preview filePath="scan.tiff" />);
  try {
    await vi.waitFor(() =>
      expect(document.querySelector('[role="alert"]')?.textContent).toBe("Image failed"),
    );
    expect(document.querySelector("img")).toBeNull();
  } finally {
    await screen.unmount();
  }
});
