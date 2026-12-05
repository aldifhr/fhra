// FILE: settingsDialogStore.ts
// Purpose: Owns the single global app-settings dialog. Opening settings never changes the URL.
// Layer: Web UI state
// Depends on: Zustand and the settings section contracts.

import type { ProviderKind } from "@fhra/contracts";
import { create } from "zustand";

import { isProviderKind } from "./providerOrdering";
import {
  normalizeSettingsSection,
  providerAccountsSectionId,
  type SettingsSectionId,
} from "./settingsNavigation";

export interface SettingsDialogRequest {
  readonly section?: SettingsSectionId | undefined;
  readonly target?: string | undefined;
  readonly account?: string | undefined;
  readonly provider?: ProviderKind | undefined;
  readonly computer?: string | undefined;
}

interface SettingsDialogStore {
  readonly isOpen: boolean;
  readonly section: SettingsSectionId;
  readonly target: string | null;
  readonly account: string | null;
  readonly provider: ProviderKind | null;
  readonly computer: string | null;
  readonly openSettings: (request?: SettingsDialogRequest) => void;
  readonly setSection: (
    section: SettingsSectionId,
    options?: { target?: string | undefined },
  ) => void;
  readonly openAccount: (instanceId: string | null) => void;
  readonly manageAccounts: (provider: ProviderKind) => void;
  readonly setComputer: (computer: string | null) => void;
  readonly closeSettings: () => void;
}

const CLOSED_STATE = {
  isOpen: false,
  section: "general" as SettingsSectionId,
  target: null,
  account: null,
  provider: null,
  computer: null,
};

export const useSettingsDialogStore = create<SettingsDialogStore>((set) => ({
  ...CLOSED_STATE,
  openSettings: (request) =>
    set({
      isOpen: true,
      section: normalizeSettingsSection(request?.section),
      target: request?.target ?? null,
      account: request?.account ?? null,
      provider:
        typeof request?.provider === "string" && isProviderKind(request.provider)
          ? request.provider
          : null,
      computer: request?.computer ?? null,
    }),
  setSection: (section, options) =>
    set({
      section,
      target: options?.target ?? null,
      account: null,
      provider: null,
    }),
  openAccount: (instanceId) =>
    set({
      section: "accounts",
      account: instanceId,
      target: null,
      provider: null,
    }),
  manageAccounts: (provider) =>
    set({
      section: "accounts",
      account: null,
      provider: null,
      target: providerAccountsSectionId(provider),
    }),
  setComputer: (computer) => set({ computer }),
  closeSettings: () => set(CLOSED_STATE),
}));
