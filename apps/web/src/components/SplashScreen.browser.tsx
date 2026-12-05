// FILE: SplashScreen.browser.tsx
// Purpose: Browser regression for the startup wordmark handoff into the route splash.
// Layer: Vitest browser tests

import "../index.css";

import { page } from "vitest/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { resetBootSplashForTests } from "~/lib/bootSplash";

import { SplashScreen } from "./SplashScreen";

const BOOT_SPLASH_LEAVING_CLASS = "app-boot-splash--leaving";

// The wordmark index.html paints before the bundle parses: React must neither rewrite it
// nor blink it out.
function paintStartupWordmark(): HTMLElement {
  const element = document.createElement("div");
  element.id = "app-boot-splash";
  element.className = "app-boot-splash";
  element.setAttribute("aria-hidden", "true");
  document.body.append(element);
  return element;
}

describe("SplashScreen", () => {
  beforeEach(() => {
    resetBootSplashForTests();
  });
  afterEach(() => {
    document.querySelectorAll("#app-boot-splash").forEach((element) => element.remove());
    resetBootSplashForTests();
  });

  it("holds the wordmark painted before the bundle parsed", async () => {
    const startupWordmark = paintStartupWordmark();

    const screen = await render(<SplashScreen />);

    await expect.element(page.getByRole("img", { name: "Fhra" })).not.toBeInTheDocument();
    expect(startupWordmark.isConnected).toBe(true);

    await screen.unmount();

    await vi.waitFor(() =>
      expect(startupWordmark.classList.contains(BOOT_SPLASH_LEAVING_CLASS)).toBe(true),
    );
  });

  it("writes its own wordmark for a later in-app load", async () => {
    await render(<SplashScreen />);

    await expect.element(page.getByRole("img", { name: "Fhra" })).toBeVisible();
  });

  it("replaces the held wordmark with the failure and its retry", async () => {
    const startupWordmark = paintStartupWordmark();

    await render(
      <SplashScreen errorMessage="The connection was lost." onRetry={() => undefined} />,
    );

    await vi.waitFor(() =>
      expect(startupWordmark.classList.contains(BOOT_SPLASH_LEAVING_CLASS)).toBe(true),
    );
    await expect.element(page.getByText("The connection was lost.")).toBeVisible();
  });
});
