// FILE: EmptyChatBackdrop.browser.tsx
// Purpose: Exercises a moving backdrop on a retained chat pane: it parks while the pane is
// hidden and picks up again when the pane is shown.

import "../../index.css";
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { EmptyChatBackdrop } from "./EmptyChatBackdrop";

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

it("parks the moving backdrop while the pane is hidden and resumes when it is shown", async () => {
  const backdropProps = { style: "rings", intensity: 100 } as const;
  const screen = await render(
    <div data-testid="pane" style={{ position: "relative", width: 480, height: 320 }}>
      <EmptyChatBackdrop {...backdropProps} />
    </div>,
  );
  try {
    const pane = page.getByTestId("pane").element() as HTMLElement;
    const backdrop = pane.querySelector("[data-empty-chat-backdrop]")!;
    const canvas = backdrop.querySelector("canvas")!;
    await expect.poll(() => getComputedStyle(backdrop).opacity, { timeout: 3_000 }).toBe("1");
    // The swells drift, and a click sends a ring across them.
    const still = canvas.toDataURL();
    await page.getByTestId("pane").click({ position: { x: 200, y: 170 } });
    await expect.poll(() => canvas.toDataURL() === still).toBe(false);

    pane.style.visibility = "hidden";
    // Give the parked pane time to be observed without a resize, then confirm that no
    // frame redraws the canvas while it stays hidden.
    await wait(150);
    const parked = canvas.toDataURL();
    await wait(250);
    expect(canvas.toDataURL()).toBe(parked);

    pane.style.visibility = "visible";
    await expect.poll(() => canvas.toDataURL() === parked, { timeout: 4_000 }).toBe(false);
  } finally {
    screen.unmount();
  }
});
