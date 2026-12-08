// FILE: imageTranscode.ts
// Purpose: Decode the allowlisted local preview formats Chromium cannot render in an
//          `<img>` element (HEIC/HEIF and TIFF) into a PNG blob.
// Layer: Web utility (browser-only)
// Exports: transcodedImageExtensionOf, tiffRgbaPixels, transcodeImageBlobToPng
// Depends on: @fhra/shared/localPreviewFiles for the canonical extension rule, plus the
//             `heic-to` and `tiff` decoders, imported only when a preview needs one.
// Notes: TIFF decoding covers greyscale and RGB(A) samples at 8, 16 or 32 bits, the
//        layouts screenshots and scans use. Indexed/palette images and other
//        photometric layouts are rejected so the preview shows its error card instead
//        of a wrong image.

import { lowerCaseExtensionOf } from "@fhra/shared/localPreviewFiles";

/**
 * Extensions the shared preview allowlist serves but Chromium cannot decode inside an
 * `<img>`. The HEIF container needs `heic-to`; TIFF has no browser decoder at all.
 */
const TRANSCODED_IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([".heic", ".heif", ".tiff"]);

/** Lower-cased extension when `filePath` views only after transcoding, else null. */
export function transcodedImageExtensionOf(filePath: string | null | undefined): string | null {
  const extension =
    filePath === null || filePath === undefined ? null : lowerCaseExtensionOf(filePath);
  return extension !== null && TRANSCODED_IMAGE_EXTENSIONS.has(extension) ? extension : null;
}

/** The decoded TIFF fields this module reads; `TiffIfd` carries the same shape. */
export interface TiffImageSamples {
  readonly width: number;
  readonly height: number;
  readonly bitsPerSample: number;
  readonly samplesPerPixel: number;
  readonly alpha: boolean;
  readonly palette?: unknown;
  readonly data: ArrayLike<number>;
}

export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8ClampedArray<ArrayBuffer>;
}

/** Expand decoded TIFF samples into the straight RGBA pixels a canvas accepts. */
export function tiffRgbaPixels(image: TiffImageSamples): RgbaImage {
  if (image.palette) {
    throw new Error("This TIFF image uses a palette that the preview cannot show.");
  }
  const samples = image.samplesPerPixel;
  if (!Number.isInteger(samples) || samples < 1 || samples > 4) {
    throw new Error("This TIFF image uses samples that the preview cannot show.");
  }
  const grey = samples < 3;
  const channels = grey ? (samples === 2 ? 2 : 1) : samples === 4 ? 4 : 3;
  const alphaIndex = grey ? (channels === 2 ? 1 : -1) : channels === 4 ? 3 : -1;
  const pixelCount = image.width * image.height;
  if (pixelCount <= 0 || image.data.length < pixelCount * channels) {
    throw new Error("This TIFF image has no readable pixels.");
  }
  // 16-bit samples scale to bytes by 257; 32-bit samples are normalized floats.
  const scale = image.bitsPerSample === 16 ? 1 / 257 : image.bitsPerSample === 32 ? 255 : 1;
  const toByte = (sample: number | undefined) => {
    const value = Math.round((sample ?? 0) * scale);
    return value < 0 ? 0 : value > 255 ? 255 : value;
  };
  const pixels = new Uint8ClampedArray(pixelCount * 4);
  for (let index = 0; index < pixelCount; index += 1) {
    const from = index * channels;
    const to = index * 4;
    const red = toByte(image.data[from]);
    pixels[to] = red;
    pixels[to + 1] = grey ? red : toByte(image.data[from + 1]);
    pixels[to + 2] = grey ? red : toByte(image.data[from + 2]);
    pixels[to + 3] = alphaIndex < 0 ? 255 : toByte(image.data[from + alphaIndex]);
  }
  return { width: image.width, height: image.height, pixels };
}

/** Decode one preview file's bytes into a PNG blob an `<img>` element can display. */
export async function transcodeImageBlobToPng(blob: Blob, extension: string): Promise<Blob> {
  if (extension === ".heic" || extension === ".heif") {
    const { heicTo } = await import("heic-to");
    return await heicTo({ blob, type: "image/png" });
  }
  if (extension !== ".tiff") {
    throw new Error("This image format needs no transcoding.");
  }
  const { decode } = await import("tiff");
  const [image] = decode(new Uint8Array(await blob.arrayBuffer()));
  if (!image) {
    throw new Error("This TIFF file contains no image.");
  }
  const { width, height, pixels } = tiffRgbaPixels(image);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("This TIFF image cannot be rendered.");
  }
  context.putImageData(new ImageData(pixels, width, height), 0, 0);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!png) {
    throw new Error("This TIFF image cannot be rendered.");
  }
  return png;
}
