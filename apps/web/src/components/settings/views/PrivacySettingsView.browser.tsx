import type { DesktopBridge, DesktopSafariAccessInfo } from "@fhra/contracts";
import { page } from "vitest/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { useSettingsDialogStore } from "~/settingsDialogStore";
import { PrivacySettingsView } from "./PrivacySettingsView";

vi.mock("../DiagnosticsSettingsPanel", () => ({
  DiagnosticsSettingsPanel: () => null,
}));

const originalBridge = window.desktopBridge;
const SUPPORTED_INFO = {
  supported: true,
  appName: "Fhra (Dev)",
  appPath: "/Applications/Fhra (Dev).app",
} as const;
const defaultInfo = async (): Promise<DesktopSafariAccessInfo> => SUPPORTED_INFO;
const safariAccess = {
  getInfo: vi.fn(defaultInfo),
  openSettings: vi.fn(async () => true),
  revealApp: vi.fn(async () => true),
};

beforeEach(() => {
  vi.clearAllMocks();
  safariAccess.getInfo.mockImplementation(defaultInfo);
  window.desktopBridge = { safariAccess } as unknown as DesktopBridge;
});
afterEach(() => {
  if (originalBridge) window.desktopBridge = originalBridge;
  else delete window.desktopBridge;
  useSettingsDialogStore.setState(useSettingsDialogStore.getInitialState(), true);
});

describe("privacy settings", () => {
  it("shows Safari access status and opens the setup sheet", async () => {
    safariAccess.getInfo.mockResolvedValue({ ...SUPPORTED_INFO, fullDiskAccess: "granted" });
    const opened = vi.fn();
    window.addEventListener("fhra:safari-access-setup", opened);
    await render(<PrivacySettingsView />);
    try {
      await expect.element(page.getByText("Full Disk Access is on.")).toBeVisible();
      await page.getByRole("button", { name: "Review access" }).click();
      expect(opened).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener("fhra:safari-access-setup", opened);
    }
  });

  it("offers setup while Full Disk Access is off", async () => {
    safariAccess.getInfo.mockResolvedValue({ ...SUPPORTED_INFO, fullDiskAccess: "denied" });
    await render(<PrivacySettingsView />);
    await expect.element(page.getByText("Full Disk Access is off.")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Set up" })).toBeVisible();
  });

  it("sends local data management to the archive section", async () => {
    await render(<PrivacySettingsView />);
    await page.getByRole("button", { name: "Manage archive" }).click();
    const state = useSettingsDialogStore.getState();
    expect(state.section).toBe("archived");
    expect(state.target).toBeNull();
  });

  it("hides Safari access on web while keeping local data controls", async () => {
    delete window.desktopBridge;
    await render(<PrivacySettingsView />);
    await expect.element(page.getByText("Conversations and files")).toBeVisible();
    await expect.element(page.getByText("Safari sign-ins")).not.toBeInTheDocument();
  });
});
