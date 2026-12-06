// FILE: customProviders.ts
// Purpose: Defines user-configured OpenAI-compatible provider endpoints (base URL,
// API key, model) plus the discovery/test requests the settings panel sends.
// Layer: Shared contracts
// Exports: CustomProvider schemas, endpoint inputs, model catalog and test results

import { Schema } from "effect";

import { TrimmedNonEmptyString } from "./baseSchemas";

const CUSTOM_PROVIDER_ID_MAX_CHARS = 64;
// Same slug rule as a provider instance id: a custom provider names its endpoint
// (`custom-work`) and its models are referenced as `custom-work/<model>`.
const CUSTOM_PROVIDER_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;

const CUSTOM_PROVIDER_NAME_MAX_CHARS = 128;
const CUSTOM_PROVIDER_BASE_URL_MAX_CHARS = 2048;
const CUSTOM_PROVIDER_API_KEY_MAX_CHARS = 4096;
const CUSTOM_PROVIDER_MODEL_MAX_CHARS = 256;

const BaseUrl = Schema.String.check(Schema.isMaxLength(CUSTOM_PROVIDER_BASE_URL_MAX_CHARS));
const ApiKey = Schema.String.check(Schema.isMaxLength(CUSTOM_PROVIDER_API_KEY_MAX_CHARS));
const ModelId = Schema.String.check(Schema.isMaxLength(CUSTOM_PROVIDER_MODEL_MAX_CHARS));

export const CustomProviderId = TrimmedNonEmptyString.check(
  Schema.isMaxLength(CUSTOM_PROVIDER_ID_MAX_CHARS),
  Schema.isPattern(CUSTOM_PROVIDER_ID_PATTERN),
);
export type CustomProviderId = typeof CustomProviderId.Type;

/** A model exactly as the endpoint's `/models` catalog reports it. */
export const CustomProviderModel = Schema.Struct({
  id: TrimmedNonEmptyString.check(Schema.isMaxLength(CUSTOM_PROVIDER_MODEL_MAX_CHARS)),
  name: Schema.optionalKey(
    Schema.String.check(Schema.isMaxLength(CUSTOM_PROVIDER_MODEL_MAX_CHARS)),
  ),
});
export type CustomProviderModel = typeof CustomProviderModel.Type;

export const CustomProviderModels = Schema.Array(CustomProviderModel);
export type CustomProviderModels = typeof CustomProviderModels.Type;

/**
 * One user-defined OpenAI-compatible endpoint: where it lives, how to authenticate,
 * and the model a chat starts on. `models` keeps the last fetched catalog so the
 * model picker still offers models while the endpoint is offline.
 */
export const CustomProvider = Schema.Struct({
  id: CustomProviderId,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(CUSTOM_PROVIDER_NAME_MAX_CHARS)),
  baseUrl: BaseUrl.pipe(Schema.withDecodingDefault(() => "")),
  apiKey: ApiKey.pipe(Schema.withDecodingDefault(() => "")),
  model: ModelId.pipe(Schema.withDecodingDefault(() => "")),
  models: CustomProviderModels.pipe(Schema.withDecodingDefault(() => [])),
  enabled: Schema.Boolean.pipe(Schema.withDecodingDefault(() => true)),
  /**
   * Opt-in for a plain-HTTP endpoint the user typed themselves (a self-hosted
   * server without TLS). Its own origin only: HTTPS stays required everywhere
   * else, and the API key travels in cleartext when this is on.
   */
  allowInsecureHttp: Schema.Boolean.pipe(Schema.withDecodingDefault(() => false)),
});
export type CustomProvider = typeof CustomProvider.Type;

export const CustomProviders = Schema.Array(CustomProvider);
export type CustomProviders = typeof CustomProviders.Type;

/**
 * Discovery input carries the form's current values rather than a stored provider
 * id, so a base URL and API key can be verified before they are saved.
 */
export const CustomProviderEndpointInput = Schema.Struct({
  baseUrl: BaseUrl,
  apiKey: Schema.optionalKey(ApiKey),
  allowInsecureHttp: Schema.optionalKey(Schema.Boolean),
});
export type CustomProviderEndpointInput = typeof CustomProviderEndpointInput.Type;

export const CustomProviderFetchModelsResult = Schema.Struct({
  models: CustomProviderModels,
  latencyMs: Schema.Number,
});
export type CustomProviderFetchModelsResult = typeof CustomProviderFetchModelsResult.Type;

export const CustomProviderTestConnectionInput = Schema.Struct({
  baseUrl: BaseUrl,
  apiKey: Schema.optionalKey(ApiKey),
  model: Schema.optionalKey(ModelId),
  allowInsecureHttp: Schema.optionalKey(Schema.Boolean),
});
export type CustomProviderTestConnectionInput = typeof CustomProviderTestConnectionInput.Type;

/**
 * A failed probe is a result, not an RPC failure: the panel shows the endpoint's
 * own answer (401, a DNS error, a missing model) beside the form.
 */
export const CustomProviderTestConnectionResult = Schema.Struct({
  ok: Schema.Boolean,
  /** One line describing the probe outcome; the panel shows it as-is. */
  detail: Schema.String.check(Schema.isMaxLength(1024)),
  latencyMs: Schema.optionalKey(Schema.Number),
  modelCount: Schema.optionalKey(Schema.Number),
  models: Schema.optionalKey(CustomProviderModels),
});
export type CustomProviderTestConnectionResult = typeof CustomProviderTestConnectionResult.Type;
