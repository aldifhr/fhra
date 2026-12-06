// FILE: appLibraryStore.ts
// Purpose: Persists which extra apps from the local catalog are installed.
// Layer: UI state store
// Exports: useAppLibraryStore

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { getExecutionStorage } from "./lib/hosts/executionStorage";
import { appById, toggleInstalledApp } from "./appLibrary.logic";

interface AppLibraryStoreState {
  installedAppIds: string[];
  installApp: (id: string) => void;
  uninstallApp: (id: string) => void;
  toggleApp: (id: string) => void;
}

const APP_LIBRARY_STORAGE_KEY = "fhra:app-library:v1";

function normalizeInstalledIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || entry.length === 0 || seen.has(entry)) continue;
    const app = appById(entry);
    if (app === null || app.builtIn) continue;
    seen.add(entry);
    ids.push(entry);
  }
  return ids;
}

export const useAppLibraryStore = create<AppLibraryStoreState>()(
  persist(
    (set) => ({
      installedAppIds: [],
      installApp: (id) => {
        const app = appById(id);
        if (app === null) return;
        set((state) => {
          const next = toggleInstalledApp(state.installedAppIds, app);
          return state.installedAppIds.includes(id) ? state : { installedAppIds: next };
        });
      },
      uninstallApp: (id) => {
        set((state) => {
          const next = state.installedAppIds.filter((entry) => entry !== id);
          return next.length === state.installedAppIds.length ? state : { installedAppIds: next };
        });
      },
      toggleApp: (id) => {
        const app = appById(id);
        if (app === null) return;
        set((state) => {
          const next = toggleInstalledApp(state.installedAppIds, app);
          return next.length === state.installedAppIds.length &&
            next.every((entry, index) => entry === state.installedAppIds[index])
            ? state
            : { installedAppIds: next };
        });
      },
    }),
    {
      name: APP_LIBRARY_STORAGE_KEY,
      storage: createJSONStorage(getExecutionStorage),
      partialize: (state) => ({ installedAppIds: state.installedAppIds }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        installedAppIds: normalizeInstalledIds(
          (persistedState as Partial<Pick<AppLibraryStoreState, "installedAppIds">> | undefined)
            ?.installedAppIds,
        ),
      }),
    },
  ),
);
