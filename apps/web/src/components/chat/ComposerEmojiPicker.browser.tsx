// FILE: ComposerEmojiPicker.browser.tsx
// Purpose: Verifies the composer emoji picker opens above the composer, filters by keyword or
//   pasted emoji, and hands the pick back to the draft.
// Layer: Browser UI test
// Depends on: vitest browser rendering helpers and the ComposerEmojiPicker component.

import "../../index.css";

import { page, userEvent } from "vitest/browser";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { ComposerEmojiPicker } from "./ComposerEmojiPicker";

describe("ComposerEmojiPicker", () => {
  it("inserts a searched emoji and closes the grid", async () => {
    const onPick = vi.fn();
    const mounted = await render(<ComposerEmojiPicker onPick={onPick} />);
    try {
      await page.getByRole("button", { name: "Insert emoji" }).click();
      const search = page.getByRole("searchbox", { name: "Search emoji" });
      await expect.element(search).toBeVisible();

      await userEvent.fill(search, "smile");
      const cell = page.getByRole("button", { name: "😀" });
      await expect.element(cell).toBeVisible();
      await cell.click();

      expect(onPick).toHaveBeenCalledExactlyOnceWith("😀");
      await expect.element(search).not.toBeInTheDocument();
    } finally {
      await mounted.unmount();
    }
  });

  it("offers an emoji pasted into the search that the bundled list lacks", async () => {
    const onPick = vi.fn();
    const mounted = await render(<ComposerEmojiPicker onPick={onPick} />);
    try {
      await page.getByRole("button", { name: "Insert emoji" }).click();
      await userEvent.fill(page.getByRole("searchbox", { name: "Search emoji" }), "😭");

      const cell = page.getByRole("button", { name: "😭" });
      await expect.element(cell).toBeVisible();
      await cell.click();
      expect(onPick).toHaveBeenCalledExactlyOnceWith("😭");
    } finally {
      await mounted.unmount();
    }
  });

  it("says there is no match instead of showing an empty grid", async () => {
    const mounted = await render(<ComposerEmojiPicker onPick={vi.fn()} />);
    try {
      await page.getByRole("button", { name: "Insert emoji" }).click();
      await userEvent.fill(page.getByRole("searchbox", { name: "Search emoji" }), "zzzzz");

      await expect
        .element(page.getByText("No emoji match. Paste any emoji to use it."))
        .toBeVisible();
      expect(page.getByRole("group", { name: "Insert emoji" }).elements()).toHaveLength(0);
    } finally {
      await mounted.unmount();
    }
  });
});
