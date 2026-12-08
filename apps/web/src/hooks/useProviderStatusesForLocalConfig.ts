// FILE: useProviderStatusesForLocalConfig.ts
// Purpose: Normalize server provider health against local binary overrides for composer-like sends.
// Layer: Web hook
// Depends on: server config query, server settings query, app settings, and provider availability normalization.

import type { CustomProvider, ServerProviderStatus } from "@fhra/contracts";
import { useQuery } from "@tanstack/react-query";

import { getCustomBinaryPathForProviderInstance, useAppSettings } from "../appSettings";
import { loadConfirmedCustomBinaryPaths } from "../confirmedCustomBinaryPathStore";
import {
  appendCustomEndpointProviderStatuses,
  normalizeProviderStatusForLocalConfig,
  providerStatusInstanceKey,
} from "../lib/providerAvailability";
import { serverConfigQueryOptions, serverSettingsQueryOptions } from "../lib/serverReactQuery";
import { isProviderKind } from "../providerOrdering";

const EMPTY_PROVIDER_STATUSES: ServerProviderStatus[] = [];
const EMPTY_CUSTOM_PROVIDERS: CustomProvider[] = [];

export function useProviderStatusesForLocalConfig(): readonly ServerProviderStatus[] {
  const { settings } = useAppSettings();
  const serverConfigQuery = useQuery(serverConfigQueryOptions());
  // The endpoint's connection lives in server settings, which the server reports
  // only once it probes the endpoint; until then its account still reads its own
  // state rather than waiting for that check.
  const customProviders = useQuery(serverSettingsQueryOptions()).data?.customProviders;
  const disabledProviders = new Set(settings.disabledProviders);

  const confirmedCustomBinaryPaths = loadConfirmedCustomBinaryPaths();
  return appendCustomEndpointProviderStatuses(
    serverConfigQuery.data?.providers ?? EMPTY_PROVIDER_STATUSES,
    customProviders ?? EMPTY_CUSTOM_PROVIDERS,
  )
    .map((status) => {
      const provider = status.driver ?? status.provider;
      if (!isProviderKind(provider)) {
        return status;
      }
      const providerInstanceId = providerStatusInstanceKey(status);
      return normalizeProviderStatusForLocalConfig({
        provider,
        status,
        customBinaryPath: getCustomBinaryPathForProviderInstance(
          settings,
          provider,
          providerInstanceId,
        ),
        confirmedCustomBinaryPath: confirmedCustomBinaryPaths[providerInstanceId],
        disabled: disabledProviders.has(provider),
      });
    })
    .flatMap((status) => (status ? [status] : []));
}
