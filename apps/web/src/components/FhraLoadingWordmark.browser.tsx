// FILE: FhraLoadingWordmark.browser.tsx
// Purpose: Browser regression for the loading wordmark drawing itself and writing again.
// Layer: Vitest browser tests

import { page } from "vitest/browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import {
  FHRA_LOADING_FULL_STOP,
  FHRA_LOADING_WORDMARK_PATHS,
  FhraLoadingWordmark,
} from "./FhraLoadingWordmark";

function readStroke(index = 0): SVGPathElement {
  return document.querySelectorAll<SVGPathElement>("svg[aria-label='Fhra'] path")[index]!;
}

describe("FhraLoadingWordmark", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("draws every stroke and lands the full stop", async () => {
    await render(<FhraLoadingWordmark />);

    await expect.element(page.getByRole("img", { name: "Fhra" })).toBeVisible();
    const paths = document.querySelectorAll("svg[aria-label='Fhra'] path");
    expect(paths).toHaveLength(FHRA_LOADING_WORDMARK_PATHS.length + 1);
    expect(paths[paths.length - 1]!.getAttribute("d")).toBe(FHRA_LOADING_FULL_STOP);
  });

  it("writes the mark again after it rests, without erasing it", async () => {
    // Only the loop's interval is fake: the redraw's own frame stays real.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await render(<FhraLoadingWordmark />);

    const stroke = readStroke();
    await vi.waitFor(() => expect(stroke.style.strokeDashoffset).toBe("0"));

    const offsets = new Set<string>();
    const record = () => offsets.add(stroke.style.strokeDashoffset);
    const observer = new MutationObserver(record);
    observer.observe(stroke, { attributes: true, attributeFilter: ["style"] });

    vi.advanceTimersByTime(6_500);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    observer.disconnect();
    record();

    // It went back to its start, and the next frame sent the pen over it again.
    expect(offsets.has("1")).toBe(true);
    expect(stroke.style.strokeDashoffset).toBe("0");
  });
});
