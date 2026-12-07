// FILE: mathSpeech.ts
// Purpose: Give rendered math a spoken accessible name via speech-rule-engine.
// Layer: Web UI utility
// Exports: ensureMathSpeechReady, mathSpeechText, applyMathSpeechLabels

// KaTeX MathML alone is read inconsistently by screen readers (raw TeX, or
// nothing). speech-rule-engine turns the same MathML into words ("x squared
// plus 1"). The engine and its mathmaps (~900 KB total) load lazily on the
// first message containing math; until then math renders exactly as before.
const SPEECH_CACHE_LIMIT = 500;

let engineReadyPromise: Promise<boolean> | null = null;
let toSpeech: ((expr: string) => string) | null = null;
const speechCache = new Map<string, string>();

async function loadLocaleMaps(locale: string): Promise<string> {
  const [base, english] = await Promise.all([
    import("speech-rule-engine/lib/mathmaps/base.json"),
    import("speech-rule-engine/lib/mathmaps/en.json"),
  ]);
  const maps: Record<string, unknown> = {
    base: base.default,
    en: english.default,
  };
  return JSON.stringify(maps[locale] ?? maps.en ?? maps.base);
}

/**
 * Loads speech-rule-engine and its English mathmaps on first use. Resolves
 * `false` when the engine cannot start (unsupported runtime, load failure):
 * callers then leave math untouched instead of repeating the attempt.
 */
export function ensureMathSpeechReady(): Promise<boolean> {
  if (engineReadyPromise) return engineReadyPromise;
  engineReadyPromise = (async () => {
    try {
      const sre = await import("speech-rule-engine");
      await sre.setupEngine({
        domain: "mathspeak",
        style: "default",
        locale: "en",
        custom: loadLocaleMaps,
      });
      await sre.engineReady();
      toSpeech = (expr) => sre.toSpeech(expr);
      return true;
    } catch {
      toSpeech = null;
      return false;
    }
  })();
  return engineReadyPromise;
}

// KaTeX embeds the raw TeX in an <annotation> for assistive tech; the speech
// engine would speak that source verbatim instead of the formula, so strip
// annotations before synthesis.
const MATHML_ANNOTATION_PATTERN = /<annotation\b[^>]*>[\s\S]*?<\/annotation>/g;
const MATHML_DOCUMENT_PATTERN = /<math\b[\s\S]*?<\/math>/;

// SRE only produces semantic speech for a bare <math> root. Handed KaTeX's
// wrapping <span class="katex">, it falls back to reading tokens ("x 2 plus 1")
// instead of the formula ("x squared plus 1"), so extract the math subtree.
function normalizeMathml(input: string): string {
  const withoutAnnotation = input.replace(MATHML_ANNOTATION_PATTERN, "");
  if (withoutAnnotation.startsWith("<math")) return withoutAnnotation;
  return MATHML_DOCUMENT_PATTERN.exec(withoutAnnotation)?.[0] ?? withoutAnnotation;
}

/** Spoken text for one MathML document, or `null` when speech is unavailable. */
export function mathSpeechText(mathml: string): string | null {
  if (!toSpeech) return null;
  const stripped = normalizeMathml(mathml);
  const cached = speechCache.get(stripped);
  if (cached !== undefined) return cached;
  try {
    const speech = toSpeech(stripped).trim();
    if (speech.length === 0) return null;
    if (speechCache.size >= SPEECH_CACHE_LIMIT) speechCache.clear();
    speechCache.set(stripped, speech);
    return speech;
  } catch {
    return null;
  }
}

/**
 * Sets `role="math"` and a spoken `aria-label` on every unlabeled `<math>`
 * element under `root`. Already-labeled elements are left alone, so repeated
 * calls after streaming updates only label newly rendered formulas.
 */
export function applyMathSpeechLabels(root: ParentNode | null): void {
  if (!root || !toSpeech) return;
  for (const mathElement of root.querySelectorAll("math")) {
    if (mathElement.getAttribute("aria-label")) continue;
    const label = mathSpeechText(mathElement.outerHTML);
    if (!label) continue;
    mathElement.setAttribute("role", "math");
    mathElement.setAttribute("aria-label", label);
  }
}
