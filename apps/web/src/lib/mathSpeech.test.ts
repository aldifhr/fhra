// FILE: mathSpeech.test.ts
// Purpose: Verify speech-rule-engine turns KaTeX MathML into spoken labels.
// Layer: Web UI utility tests

import katex from "katex";
import { describe, expect, it } from "vitest";
import { applyMathSpeechLabels, ensureMathSpeechReady, mathSpeechText } from "./mathSpeech";

const HEAVY_ENGINE_TEST_TIMEOUT_MS = 60_000;

function mathmlOf(tex: string): string {
  return katex.renderToString(tex, { output: "mathml", throwOnError: false });
}

// Minimal stand-in for a rendered <math> element: applyMathSpeechLabels only
// reads outerHTML and the aria attributes, and the unit suite runs without a
// DOM, so a stub keeps the test in the node lane.
function fakeMath(outerHTML: string, presetLabel?: string) {
  const attributes = new Map<string, string>();
  if (presetLabel !== undefined) attributes.set("aria-label", presetLabel);
  return {
    element: {
      outerHTML,
      getAttribute: (name: string) => attributes.get(name) ?? null,
      setAttribute: (name: string, value: string) => {
        attributes.set(name, value);
      },
    },
    attributes,
  };
}

describe("mathSpeech", () => {
  it(
    "speaks formulas instead of the raw TeX in the annotation",
    async () => {
      await expect(ensureMathSpeechReady()).resolves.toBe(true);

      expect(mathSpeechText(mathmlOf("x^2+1"))).toBe("x squared plus 1");
      expect(mathSpeechText(mathmlOf("\\frac{a}{b}"))).toContain("Fraction");
    },
    HEAVY_ENGINE_TEST_TIMEOUT_MS,
  );

  it(
    "labels rendered math elements with role and aria-label",
    async () => {
      await expect(ensureMathSpeechReady()).resolves.toBe(true);

      const { element, attributes } = fakeMath(mathmlOf("x^2+1"));
      const root = {
        querySelectorAll: () => [element],
      } as unknown as ParentNode;
      applyMathSpeechLabels(root);

      expect(attributes.get("role")).toBe("math");
      expect(attributes.get("aria-label")).toBe("x squared plus 1");
    },
    HEAVY_ENGINE_TEST_TIMEOUT_MS,
  );

  it(
    "leaves already-labeled math elements untouched",
    async () => {
      await expect(ensureMathSpeechReady()).resolves.toBe(true);

      const { element, attributes } = fakeMath(mathmlOf("x^2+1"), "existing label");
      const root = {
        querySelectorAll: () => [element],
      } as unknown as ParentNode;
      applyMathSpeechLabels(root);

      expect(attributes.get("aria-label")).toBe("existing label");
      expect(attributes.has("role")).toBe(false);
    },
    HEAVY_ENGINE_TEST_TIMEOUT_MS,
  );
});
