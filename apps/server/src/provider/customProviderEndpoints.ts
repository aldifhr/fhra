// FILE: customProviderEndpoints.ts
// Purpose: Fetches a user-configured OpenAI-compatible endpoint's model catalog and
// probes it, so Settings → Providers can verify BASE_URL, API key and model.
// Layer: Server provider discovery helper (no adapter, no session)
// Exports: normalizeCustomProviderBaseUrl, readCustomProviderModelCatalog,
//          fetchCustomProviderModels, testCustomProviderConnection

import type {
  CustomProviderEndpointInput,
  CustomProviderFetchModelsResult,
  CustomProviderModel,
  CustomProviderTestConnectionInput,
  CustomProviderTestConnectionResult,
} from "@fhra/contracts";
import { decodeOutboundJson, outboundHttp } from "@fhra/shared/outboundHttp";
import { Effect } from "effect";

/** Discovery headroom: a big catalog plus its JSON envelope over one connection. */
const CATALOG_TIMEOUT_MS = 10_000;
const PROBE_TIMEOUT_MS = 20_000;
const MAX_CATALOG_BYTES = 4 * 1024 * 1024;
const MAX_PROBE_BYTES = 64 * 1024;

/**
 * Accepts the base URL a user copies from a provider dashboard, including the one
 * ending in `/chat/completions` or `/models`, and returns the `/v1`-style root the
 * OpenAI protocol expects. Anything that is not an absolute http(s) URL without
 * inline credentials, a query or a fragment is refused rather than guessed at.
 */
export function normalizeCustomProviderBaseUrl(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  if (url.username || url.password || url.search || url.hash) return undefined;
  const path = url.pathname.replace(/\/+$/u, "").replace(/(?:\/chat\/completions|\/models)$/u, "");
  return `${url.origin}${path}`;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function trimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Reads an OpenAI `/models` answer. Entries without a usable id are dropped so one
 * malformed catalog row cannot break the picker, and a model keeps its own display
 * name when the endpoint reports one.
 */
export function readCustomProviderModelCatalog(value: unknown): CustomProviderModel[] {
  const data = record(value)?.data;
  if (!Array.isArray(data)) return [];
  const models = new Map<string, CustomProviderModel>();
  for (const entry of data) {
    const dto = record(entry);
    const id = trimmedString(dto?.id);
    if (!id || [...id].length > 256) continue;
    const name = trimmedString(dto?.name) ?? trimmedString(dto?.display_name);
    models.set(id, name && [...name].length <= 256 ? { id, name } : { id });
  }
  return [...models.values()].toSorted((left, right) => left.id.localeCompare(right.id));
}

const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isPlainHttp(baseUrl: string): boolean {
  return new URL(baseUrl).protocol === "http:";
}

function isLoopbackBaseUrl(baseUrl: string): boolean {
  return LOOPBACK_HOSTNAMES.has(new URL(baseUrl).hostname);
}

/**
 * A plain-HTTP endpoint outside loopback reaches the server only when the user
 * opted in for that exact origin; the shared outbound boundary otherwise
 * requires HTTPS, since this endpoint's API key would travel in cleartext.
 */
function assertPlainHttpAllowed(baseUrl: string, allowInsecureHttp: boolean | undefined): void {
  if (!isPlainHttp(baseUrl) || isLoopbackBaseUrl(baseUrl) || allowInsecureHttp === true) return;
  throw new Error(
    "This base URL is plain HTTP, so its API key would travel unencrypted. Use an https:// URL, or turn on 'Allow plaintext HTTP' for this endpoint.",
  );
}

function endpointPolicy(
  baseUrl: string,
  timeoutMs: number,
  maxResponseBytes: number,
  allowInsecureHttp: boolean | undefined,
) {
  const origin = new URL(baseUrl).origin;
  const loopback = isLoopbackBaseUrl(baseUrl);
  return {
    service: "custom-provider-endpoint",
    allowedOrigins: [origin],
    timeoutMs,
    maxRequestBytes: 8 * 1024,
    maxResponseBytes,
    maxRedirects: 0,
    maxConcurrent: 2,
    maxQueued: 4,
    // A custom endpoint is usually a local server (Ollama, LM Studio, vLLM) that the
    // user typed themselves, so private addresses stay reachable; nothing else is.
    requirePublicAddress: false,
    ...(loopback ? { allowLoopbackHttp: true as const } : {}),
    // Plain HTTP stays pinned to the one origin the user opted in for.
    ...(isPlainHttp(baseUrl) && allowInsecureHttp === true && !loopback
      ? { allowPlainHttpOrigins: [origin] }
      : {}),
  };
}

function authorizationHeaders(apiKey: string | undefined): Record<string, string> | undefined {
  const key = apiKey?.trim();
  return key ? { authorization: `Bearer ${key}` } : undefined;
}

function statusDetail(status: number): string {
  if (status === 401 || status === 403)
    return `The endpoint rejected the API key (HTTP ${status}).`;
  if (status === 404) return "No /models endpoint at this base URL (HTTP 404).";
  if (status >= 500) return `The endpoint failed the request (HTTP ${status}).`;
  return `The endpoint answered HTTP ${status}.`;
}

function errorMessage(cause: unknown): string {
  if (cause instanceof Error && cause.message.trim()) return cause.message.trim();
  return "The endpoint could not be reached.";
}

async function requestCatalog(
  input: {
    readonly baseUrl: string;
    readonly apiKey?: string | undefined;
    readonly allowInsecureHttp?: boolean | undefined;
  },
  options: {
    readonly request?: typeof outboundHttp.request;
    readonly timeoutMs?: number;
  } = {},
): Promise<CustomProviderFetchModelsResult> {
  const baseUrl = normalizeCustomProviderBaseUrl(input.baseUrl);
  if (!baseUrl)
    throw new Error("Enter an absolute http(s) base URL, such as https://api.example.com/v1.");
  assertPlainHttpAllowed(baseUrl, input.allowInsecureHttp);
  const request = options.request ?? outboundHttp.request.bind(outboundHttp);
  const startedAt = Date.now();
  const response = await request({
    url: `${baseUrl}/models`,
    method: "GET",
    headers: authorizationHeaders(input.apiKey),
    policy: endpointPolicy(
      baseUrl,
      options.timeoutMs ?? CATALOG_TIMEOUT_MS,
      MAX_CATALOG_BYTES,
      input.allowInsecureHttp,
    ),
  });
  if (response.status !== 200) throw new Error(statusDetail(response.status));
  const models = readCustomProviderModelCatalog(
    decodeOutboundJson(response, { maxDepth: 8, maxNodes: 50_000 }),
  );
  if (models.length === 0) throw new Error("The endpoint listed no models at /models.");
  return { models, latencyMs: Date.now() - startedAt };
}

/**
 * One probe for the whole form: the catalog proves BASE_URL and API key, and a
 * single-token chat completion additionally proves the selected model is served.
 * A failed probe is a result, not a thrown error, so the panel can show it.
 */
async function probeEndpoint(
  input: CustomProviderTestConnectionInput,
  options: {
    readonly request?: typeof outboundHttp.request;
    readonly timeoutMs?: number;
  } = {},
): Promise<CustomProviderTestConnectionResult> {
  const baseUrl = normalizeCustomProviderBaseUrl(input.baseUrl);
  if (!baseUrl) {
    return {
      ok: false,
      detail: "Enter an absolute http(s) base URL, such as https://api.example.com/v1.",
    };
  }
  const request = options.request ?? outboundHttp.request.bind(outboundHttp);
  const startedAt = Date.now();
  let catalog: CustomProviderFetchModelsResult;
  try {
    assertPlainHttpAllowed(baseUrl, input.allowInsecureHttp);
    catalog = await requestCatalog(
      { baseUrl, apiKey: input.apiKey, allowInsecureHttp: input.allowInsecureHttp },
      options,
    );
  } catch (cause) {
    return { ok: false, detail: errorMessage(cause) };
  }
  const model = input.model?.trim();
  if (!model) {
    return {
      ok: true,
      detail: `Reached ${catalog.models.length} ${catalog.models.length === 1 ? "model" : "models"}. Choose one below.`,
      latencyMs: Date.now() - startedAt,
      modelCount: catalog.models.length,
      models: catalog.models,
    };
  }
  if (!catalog.models.some((entry) => entry.id === model)) {
    return {
      ok: false,
      detail: `The endpoint does not list '${model}'. Fetch models and choose one it serves.`,
      latencyMs: Date.now() - startedAt,
      modelCount: catalog.models.length,
      models: catalog.models,
    };
  }
  try {
    const response = await request({
      url: `${baseUrl}/chat/completions`,
      method: "POST",
      headers: {
        ...authorizationHeaders(input.apiKey),
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
        stream: false,
      }),
      policy: endpointPolicy(
        baseUrl,
        options.timeoutMs ?? PROBE_TIMEOUT_MS,
        MAX_PROBE_BYTES,
        input.allowInsecureHttp,
      ),
    });
    if (response.status !== 200) {
      return {
        ok: false,
        detail: `The endpoint listed '${model}' but ${statusDetail(response.status)
          .replace(/^The endpoint /u, "it ")
          .replace(/^No/u, "no")}`,
        latencyMs: Date.now() - startedAt,
        modelCount: catalog.models.length,
        models: catalog.models,
      };
    }
  } catch (cause) {
    return {
      ok: false,
      detail: errorMessage(cause),
      latencyMs: Date.now() - startedAt,
      modelCount: catalog.models.length,
      models: catalog.models,
    };
  }
  return {
    ok: true,
    detail: `Connected. '${model}' answered a test completion.`,
    latencyMs: Date.now() - startedAt,
    modelCount: catalog.models.length,
    models: catalog.models,
  };
}

/** RPC body for Settings → Providers → Fetch models. */
export const fetchCustomProviderModels = (
  input: CustomProviderEndpointInput,
  options: { readonly request?: typeof outboundHttp.request } = {},
): Effect.Effect<CustomProviderFetchModelsResult, Error> =>
  Effect.tryPromise({
    try: () => requestCatalog(input, options),
    catch: (cause) => new Error(errorMessage(cause)),
  });

/** RPC body for Settings → Providers → Test connection. */
export const testCustomProviderConnection = (
  input: CustomProviderTestConnectionInput,
  options: { readonly request?: typeof outboundHttp.request } = {},
): Effect.Effect<CustomProviderTestConnectionResult, never> =>
  Effect.promise(() => probeEndpoint(input, options));
