// FILE: piCustomProviders.ts
// Purpose: Registers Settings → Providers → Custom providers as Pi providers, so an
// OpenAI-compatible endpoint's models appear in the picker and run on the Pi runtime.
// Layer: Server provider adapter support (no process, no session)
// Exports: piCustomProviderId, piCustomProviderModelSlug, piCustomProviderModels,
//          customProvidersForModelCatalog, registerPiCustomProviders

import type { CustomProvider } from "@fhra/contracts";
import type { Api, Model } from "@earendil-works/pi-ai";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";

const PI_CUSTOM_PROVIDER_PREFIX = "custom-";
const PI_CUSTOM_PROVIDER_ID_MAX_CHARS = 64;
const PI_CUSTOM_PROVIDER_DEFAULT_CONTEXT_WINDOW = 32_768;
const PI_CUSTOM_PROVIDER_DEFAULT_MAX_TOKENS = 8_192;
/**
 * Pi offers a provider's models only when it has a credential, and a local
 * endpoint without authentication ignores the header it then receives.
 */
const PI_CUSTOM_PROVIDER_PLACEHOLDER_KEY = "no-key";

/** The Pi provider id a custom provider registers under; a stable, lowercase slug. */
export function piCustomProviderId(provider: Pick<CustomProvider, "id">): string {
  const slug = provider.id
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return `${PI_CUSTOM_PROVIDER_PREFIX}${slug || "provider"}`.slice(
    0,
    PI_CUSTOM_PROVIDER_ID_MAX_CHARS,
  );
}

/** The model reference the picker and a saved selection carry: `custom-x/<model>`. */
export function piCustomProviderModelSlug(
  provider: Pick<CustomProvider, "id">,
  modelId: string,
): string {
  return `${piCustomProviderId(provider)}/${modelId}`;
}

/**
 * Pi needs limits for every model and the endpoint reports none we trust, so a
 * conservative default keeps a turn inside a window Fhra can still compact.
 * Cost stays zero: the endpoint's own pricing is never assumed.
 */
export function piCustomProviderModels(
  provider: Pick<CustomProvider, "id" | "name" | "baseUrl" | "models">,
): ReadonlyArray<Model<"openai-completions">> {
  const piProvider = piCustomProviderId(provider);
  return provider.models.map((model) => ({
    id: model.id,
    name: model.name?.trim() || model.id,
    provider: piProvider,
    api: "openai-completions" as const,
    baseUrl: provider.baseUrl.trim(),
    reasoning: false,
    input: ["text"] as const,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: PI_CUSTOM_PROVIDER_DEFAULT_CONTEXT_WINDOW,
    maxTokens: PI_CUSTOM_PROVIDER_DEFAULT_MAX_TOKENS,
  }));
}

/**
 * Only a complete entry registers: a disabled endpoint, a missing base URL, or an
 * endpoint whose catalog was never fetched has nothing the picker can offer.
 */
export function customProvidersForModelCatalog(
  providers: ReadonlyArray<CustomProvider>,
): ReadonlyArray<CustomProvider> {
  return providers.filter(
    (provider) =>
      provider.enabled &&
      provider.baseUrl.trim().length > 0 &&
      provider.models.length > 0 &&
      provider.model.trim().length > 0,
  );
}

type RegisterableModelRuntime = Pick<ModelRuntime, "registerProvider">;

/**
 * Registers the catalog the panel last fetched, so starting a session costs no
 * network round trip and an offline endpoint keeps its models through a restart.
 * The endpoint's key travels with the provider config, never into a file here.
 */
export function registerPiCustomProviders(
  runtime: RegisterableModelRuntime,
  providers: ReadonlyArray<CustomProvider>,
): ReadonlyArray<string> {
  const registered: string[] = [];
  for (const provider of customProvidersForModelCatalog(providers)) {
    const models = piCustomProviderModels(provider);
    if (models.length === 0) continue;
    const apiKey = provider.apiKey.trim() || PI_CUSTOM_PROVIDER_PLACEHOLDER_KEY;
    runtime.registerProvider(piCustomProviderId(provider), {
      name: provider.name.trim() || piCustomProviderId(provider),
      api: models[0]!.api satisfies Api,
      baseUrl: provider.baseUrl.trim(),
      apiKey,
      models: models.map((model) => ({
        id: model.id,
        name: model.name,
        reasoning: false,
        input: ["text"] as const,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: model.contextWindow,
        maxTokens: model.maxTokens,
      })),
    });
    registered.push(piCustomProviderId(provider));
  }
  return registered;
}
