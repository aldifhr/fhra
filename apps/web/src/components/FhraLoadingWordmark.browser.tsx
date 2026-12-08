// FILE: FhraLoadingWordmark.browser.tsx
// Purpose: Browser regression for the loading wordmark inking in and re-inking after a rest.
// Layer: Vitest browser tests

import { page } from "vitest/browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { FHRA_WORDMARK_TEXT, FhraLoadingWordmark } from "./FhraLoadingWordmark";

function readWordmark(): HTMLElement {
  return document.querySelector<HTMLElement>("[role='img'][aria-label='Fhra']")!;
}

/** Two frames: the re-ink's frame runs, then the style settles for the observer. */
function nextFrames(): Promise<void> {
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
}

/** Records every opacity the mark lands on, so a fast dim is not missed by polling. */
function watchOpacities(mark: HTMLElement): { seen: Set<string>; stop: () => Set<string> } {
  const seen = new Set<string>([mark.style.opacity]);
  const observer = new MutationObserver(() => seen.add(mark.style.opacity));
  observer.observe(mark, { attributes: true, attributeFilter: ["style"] });
  return {
    seen,
    stop: () => {
      observer.disconnect();
      seen.add(mark.style.opacity);
      return seen;
    },
  };
}

describe("FhraLoadingWordmark", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the lowercase lockup as the mark", async () => {
    await render(<FhraLoadingWordmark />);

    await expect.element(page.getByRole("img", { name: "Fhra" })).toBeVisible();
    expect(readWordmark().textContent).toBe(FHRA_WORDMARK_TEXT);
  });

  it("re-inks after it rests, without vanishing", async () => {
    // Only the loop's interval is fake: the re-ink's own frame stays real.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await render(<FhraLoadingWordmark />);

    const mark = readWordmark();
    await vi.waitFor(() => expect(mark.style.opacity).toBe("1"));

    const { stop } = watchOpacities(mark);
    vi.advanceTimersByTime(6_500);
    await nextFrames();
    const seen = stop();

    // It dimmed and came back, so the face never blanks while it is loading.
    expect(seen.has("0.4")).toBe(true);
    expect(mark.style.opacity).toBe("1");
  });

  it("holds the finished mark for a longer rest before re-inking", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await render(<FhraLoadingWordmark rewriteAfterMs={9_000} />);

    const mark = readWordmark();
    // The first ink lands within a frame; waiting for it with `vi.waitFor` would advance
    // the fake interval and eat the rest we are measuring.
    await nextFrames();
    expect(mark.style.opacity).toBe("1");

    const { seen, stop } = watchOpacities(mark);

    // Still resting just before the longer interval elapses.
    vi.advanceTimersByTime(8_900);
    await nextFrames();
    expect(seen.has("0.4")).toBe(false);

    // The mark re-inks on the requested beat.
    vi.advanceTimersByTime(100);
    await nextFrames();
    stop();

    expect(seen.has("0.4")).toBe(true);
    expect(mark.style.opacity).toBe("1");
  });
});
