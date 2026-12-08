import { describe, expect, it } from "vitest";

import { tiffRgbaPixels, transcodedImageExtensionOf } from "./imageTranscode";

const samples = (input: {
  width?: number;
  height?: number;
  bitsPerSample?: number;
  samplesPerPixel?: number;
  alpha?: boolean;
  palette?: unknown;
  data: number[];
}) =>
  tiffRgbaPixels({
    width: input.width ?? 1,
    height: input.height ?? 1,
    bitsPerSample: input.bitsPerSample ?? 8,
    samplesPerPixel: input.samplesPerPixel ?? 1,
    alpha: input.alpha ?? false,
    palette: input.palette,
    data: input.data,
  });

describe("preview formats Chromium cannot decode", () => {
  it.each([
    ["photo.heic", ".heic"],
    ["Photos/IMG_0001.HEIF", ".heif"],
    ["scan.TIFF", ".tiff"],
    ["C:\\shots\\scan.tiff", ".tiff"],
  ])("transcodes %s", (filePath, expected) => {
    expect(transcodedImageExtensionOf(filePath)).toBe(expected);
  });

  it.each(["photo.png", "photo.jpg", "photo.webp", "photo.tif", "README.md", "", "photo"])(
    "keeps %s on the direct image path",
    (filePath) => {
      expect(transcodedImageExtensionOf(filePath)).toBeNull();
    },
  );

  it.each([null, undefined])("keeps a missing path %s on the direct image path", (filePath) => {
    expect(transcodedImageExtensionOf(filePath)).toBeNull();
  });
});

describe("TIFF samples to RGBA pixels", () => {
  it("replicates greyscale samples across the colour channels", () => {
    expect(Array.from(samples({ width: 3, data: [0, 128, 255] }).pixels)).toEqual([
      0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255,
    ]);
  });

  it("keeps an alpha channel next to greyscale samples", () => {
    expect(
      Array.from(samples({ samplesPerPixel: 2, alpha: true, data: [120, 64] }).pixels),
    ).toEqual([120, 120, 120, 64]);
  });

  it("scales 16-bit RGB samples to bytes", () => {
    expect(
      Array.from(
        samples({
          bitsPerSample: 16,
          samplesPerPixel: 3,
          data: [65535, 32896, 0],
        }).pixels,
      ),
    ).toEqual([255, 128, 0, 255]);
  });

  it("keeps an alpha channel next to RGB samples", () => {
    expect(
      Array.from(samples({ samplesPerPixel: 4, alpha: true, data: [10, 20, 30, 40] }).pixels),
    ).toEqual([10, 20, 30, 40]);
  });

  it("scales normalized 32-bit float samples to bytes", () => {
    expect(
      Array.from(samples({ bitsPerSample: 32, samplesPerPixel: 3, data: [1, 0.5, 0] }).pixels),
    ).toEqual([255, 128, 0, 255]);
  });

  it("rejects indexed images instead of showing their palette index as grey", () => {
    expect(() => samples({ palette: [[0, 0, 0]], data: [0] })).toThrow(/palette/);
  });

  it("rejects a sample layout the preview cannot show", () => {
    expect(() => samples({ samplesPerPixel: 5, data: [1, 2, 3, 4, 5] })).toThrow(/samples/);
  });

  it("rejects an image whose samples are shorter than its dimensions", () => {
    expect(() => samples({ width: 2, samplesPerPixel: 3, data: [1, 2, 3] })).toThrow(/pixels/);
  });
});
