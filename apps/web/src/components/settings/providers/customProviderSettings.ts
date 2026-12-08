// FILE: customProviderSettings.ts
// Purpose: The one save path for Settings → Providers → Custom providers: the server
//          stores the endpoint list, and the picker refetches the models it serves.
// Layer: Settings model
// Exports: useSaveCustomProviders

import type { CustomProvider } from "@fhra/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { toastManager } from "~/components/ui/toast";
import { providerDiscoveryQueryKeys } from "~/lib/providerDiscoveryReactQuery";
import { serverQueryKeys } from "~/lib/serverReactQuery";
import { ensureNativeApi } from "~/nativeApi";

/** The stored shape: trimmed connection fields, and the id as the name's fallback. */
export function customProvidersForServer(
  customProviders: ReadonlyArray<CustomProvider>,
): ReadonlyArray<CustomProvider> {
  return customProviders.map((provider) => ({
    id: provider.id,
    name: provider.name.trim() || provider.id,
    baseUrl: provider.baseUrl.trim(),
    apiKey: provider.apiKey.trim(),
    model: provider.model.trim(),
    models: [...provider.models],
    enabled: provider.enabled,
    allowInsecureHttp: provider.allowInsecureHttp,
  }));
}

/**
 * Saves the endpoint list the server holds. Both the endpoint editor and the Agents
 * list switch entries through it, so one write path owns the picker refresh.
 */
export function useSaveCustomProviders() {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const saveCustomProviders = useCallback(
    async (customProviders: ReadonlyArray<CustomProvider>): Promise<boolean> => {
      setSaving(true);
      try {
        const api = ensureNativeApi();
        const settings = await api.server.updateSettings({
          customProviders: customProvidersForServer(customProviders),
        });
        queryClient.setQueryData(serverQueryKeys.settings(), settings);
        // The picker reads models from the provider runtime, so a saved endpoint must
        // refetch the catalog instead of showing the previous model list. Switching an
        // entry also changes its status, which the provider config carries.
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: providerDiscoveryQueryKeys.all }),
          queryClient.invalidateQueries({ queryKey: serverQueryKeys.config() }),
        ]).catch(() => undefined);
        return true;
      } catch (cause) {
        toastManager.add({
          type: "error",
          title: "Could not save custom providers",
          description: cause instanceof Error ? cause.message : "The server rejected the change.",
        });
        return false;
      } finally {
        setSaving(false);
      }
    },
    [queryClient],
  );

  return { saveCustomProviders, saving };
}
