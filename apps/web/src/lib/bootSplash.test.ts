// FILE: bootSplash.test.ts
// Purpose: Cover the startup wordmark handoff between index.html's painted splash and the app.
// Layer: Web unit tests

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  claimBootSplash,
  releaseBootSplash,
  releaseBootSplashIfUnclaimed,
  resetBootSplashForTests,
  scheduleBootSplashRelease,
} from "./bootSplash";

const BOOT_SPLASH_ID = "app-boot-splash";
const BOOT_SPLASH_LEAVING_CLASS = "app-boot-splash--leaving";
const BOOT_SPLASH_ADOPTED_CLASS = "app-boot-splash--adopted";

type PaintedBootSplash = ReturnType<typeof paintBootSplash>;

function paintBootSplash() {
  const classes = new Set<string>();
  return {
    classList: {
      add: (name: string) => classes.add(name),
      has: (name: string) => classes.has(name),
    },
    remove: vi.fn(),
  };
}

let painted: PaintedBootSplash | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  // Node has neither: the module touches only these two, and the timers stay fake.
  vi.stubGlobal("window", {
    setTimeout: (handler: () => void, ms?: number) => globalThis.setTimeout(handler, ms),
    clearTimeout: (id: number) => globalThis.clearTimeout(id),
  });
  vi.stubGlobal("document", {
    getElementById: (id: string) => (id === BOOT_SPLASH_ID ? painted : null),
  });
  painted = null;
  resetBootSplashForTests();
  painted = paintBootSplash();
});

afterEach(() => {
  painted?.remove.mockClear();
  painted = null;
  resetBootSplashForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("boot splash handoff", () => {
  it("holds the wordmark painted before the bundle parsed", () => {
    expect(claimBootSplash()).toBe(true);
    expect(claimBootSplash()).toBe(true);
    expect(painted?.classList.has(BOOT_SPLASH_LEAVING_CLASS)).toBe(false);
    expect(painted?.classList.has(BOOT_SPLASH_ADOPTED_CLASS)).toBe(true);
  });

  it("paints its own wordmark when the app booted without one", () => {
    painted = null;
    expect(claimBootSplash()).toBe(false);
  });

  it("keeps the wordmark through a StrictMode remount", () => {
    expect(claimBootSplash()).toBe(true);
    scheduleBootSplashRelease();
    expect(claimBootSplash()).toBe(true);

    vi.runAllTimers();

    expect(painted?.classList.has(BOOT_SPLASH_LEAVING_CLASS)).toBe(false);
    expect(painted?.remove).not.toHaveBeenCalled();
  });

  it("fades the wordmark out once the splash that held it unmounts", () => {
    expect(claimBootSplash()).toBe(true);
    scheduleBootSplashRelease();

    vi.advanceTimersByTime(0);
    expect(painted?.classList.has(BOOT_SPLASH_LEAVING_CLASS)).toBe(true);
    expect(painted?.remove).not.toHaveBeenCalled();

    vi.advanceTimersByTime(300);
    expect(painted?.remove).toHaveBeenCalledOnce();
    expect(claimBootSplash()).toBe(false);
  });

  it("retires an unadopted wordmark when the first route renders content", () => {
    releaseBootSplashIfUnclaimed();

    expect(painted?.classList.has(BOOT_SPLASH_LEAVING_CLASS)).toBe(true);
    expect(painted?.classList.has(BOOT_SPLASH_ADOPTED_CLASS)).toBe(false);
  });

  it("leaves the wordmark to the route splash that adopted it", () => {
    expect(claimBootSplash()).toBe(true);

    releaseBootSplashIfUnclaimed();

    expect(painted?.classList.has(BOOT_SPLASH_LEAVING_CLASS)).toBe(false);
    expect(painted?.remove).not.toHaveBeenCalled();
  });

  it("retires the wordmark when the held route reports a failure", () => {
    expect(claimBootSplash()).toBe(true);

    releaseBootSplash();

    expect(painted?.classList.has(BOOT_SPLASH_LEAVING_CLASS)).toBe(true);
  });
});
