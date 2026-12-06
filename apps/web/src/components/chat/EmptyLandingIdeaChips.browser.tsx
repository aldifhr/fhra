// FILE: EmptyLandingIdeaChips.browser.tsx
// Purpose: Browser regression for the starter prompts under the blank-chat heading.
// Layer: Vitest browser tests

import { page } from "vitest/browser";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import type { ThreadId } from "@fhra/contracts";

import { EmptyLandingIdeaChips } from "./EmptyLandingIdeaChips";

const RECENT_THREAD = { id: "t1" as ThreadId, title: "Fix login" };

describe("EmptyLandingIdeaChips", () => {
  it("leads with the recent thread and pending changes", async () => {
    const onOpenThread = vi.fn();
    const onPickIdea = vi.fn();
    await render(
      <EmptyLandingIdeaChips
        changedFileCount={3}
        recentThread={RECENT_THREAD}
        onOpenThread={onOpenThread}
        onPickIdea={onPickIdea}
      />,
    );

    await expect.element(page.getByRole("button", { name: "Continue “Fix login”" })).toBeVisible();
    await page.getByRole("button", { name: "Review 3 changed files" }).click();
    expect(onPickIdea).toHaveBeenCalledWith(
      "Review my uncommitted changes. Flag bugs, risky edits, and missing tests, but do not change any files yet.",
    );

    await page.getByRole("button", { name: "Continue “Fix login”" }).click();
    expect(onOpenThread).toHaveBeenCalledWith("t1");
  });

  it("drops the review chip when the tree is clean", async () => {
    await render(
      <EmptyLandingIdeaChips
        changedFileCount={0}
        recentThread={null}
        onOpenThread={() => undefined}
        onPickIdea={() => undefined}
      />,
    );

    await expect.element(page.getByRole("button", { name: "Explain this codebase" })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: /Review \d+ changed file/ }))
      .not.toBeInTheDocument();
  });
});
