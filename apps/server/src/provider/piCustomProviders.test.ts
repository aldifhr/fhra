import type { CustomProvider } from "@fhra/contracts";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";

import {
  customProvidersForModelCatalog,
  piCustomProviderId,
  piCustomProviderModels,
  piCustomProviderModelSlug,
  registerPiCustomProviders,
} from "./piCustomProviders";

function provider(overrides: Partial<CustomProvider> = {}): CustomProvider {
  return {
    id: "NineRouter",
    name: "9router",
    baseUrl: "http://43.133.32.206:20128/v1",
    apiKey: "sk-test",
    model: "qwen3",
    models: [{ id: "qwen3", name: "Qwen 3" }, { id: "gpt-4o-mini" }],
    enabled: true,
    allowInsecureHttp: true,
    ...overrides,
  };
}

function fakeRuntime() {
  const registered = new Map<string, Record<string, unknown>>();
  const runtime = {
    registerProvider: (providerId: string, config: Record<string, unknown>) => {
      registered.set(providerId, config);
    },
  } as unknown as Pick<ModelRuntime, "registerProvider">;
  return { runtime, registered };
}

describe("piCustomProviderId", () => {
  it("slugs a settings id into a Pi provider id", () => {
    expect(piCustomProviderId({ id: "NineRouter" })).toBe("custom-ninerouter");
    expect(piCustomProviderId({ id: "work_endpoint" })).toBe("custom-work-endpoint");
  });

  it("keeps a provider id usable when the settings id has no letters", () => {
    expect(piCustomProviderId({ id: "___" })).toBe("custom-provider");
  });
});

describe("piCustomProviderModelSlug", () => {
  it("builds the reference the picker and a saved selection carry", () => {
    expect(piCustomProviderModelSlug({ id: "NineRouter" }, "qwen3")).toBe(
      "custom-ninerouter/qwen3",
    );
  });
});

describe("piCustomProviderModels", () => {
  it("describes each fetched model with conservative limits", () => {
    const models = piCustomProviderModels(provider());
    expect(models.map((model) => model.id)).toEqual(["qwen3", "gpt-4o-mini"]);
    expect(models[0]).toMatchObject({
      name: "Qwen 3",
      provider: "custom-ninerouter",
      api: "openai-completions",
      baseUrl: "http://43.133.32.206:20128/v1",
      reasoning: false,
      input: ["text"],
      contextWindow: 32768,
      maxTokens: 8192,
    });
    // A model the endpoint did not name keeps its id as the display name.
    expect(models[1]?.name).toBe("gpt-4o-mini");
    expect(models[0]?.cost).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
  });
});

describe("customProvidersForModelCatalog", () => {
  it("offers only a complete, enabled entry", () => {
    expect(customProvidersForModelCatalog([])).toEqual([]);
    expect(customProvidersForModelCatalog([provider({ enabled: false })])).toEqual([]);
    expect(customProvidersForModelCatalog([provider({ baseUrl: "  " })])).toEqual([]);
    expect(customProvidersForModelCatalog([provider({ models: [] })])).toEqual([]);
    expect(customProvidersForModelCatalog([provider({ model: "" })])).toEqual([]);
    expect(customProvidersForModelCatalog([provider()])).toHaveLength(1);
  });
});

describe("registerPiCustomProviders", () => {
  it("registers the fetched catalog with its endpoint and key", () => {
    const { runtime, registered } = fakeRuntime();
    expect(registerPiCustomProviders(runtime, [provider()])).toEqual(["custom-ninerouter"]);
    const config = registered.get("custom-ninerouter");
    expect(config).toMatchObject({
      name: "9router",
      api: "openai-completions",
      baseUrl: "http://43.133.32.206:20128/v1",
      apiKey: "sk-test",
    });
    const models = config?.models as Array<{ id: string }> | undefined;
    expect(models?.map((model) => model.id)).toEqual(["qwen3", "gpt-4o-mini"]);
  });

  it("registers a keyless local endpoint with a placeholder Pi accepts", () => {
    const { runtime, registered } = fakeRuntime();
    registerPiCustomProviders(runtime, [
      provider({ apiKey: "", baseUrl: "http://127.0.0.1:11434/v1" }),
    ]);
    // Pi shows a provider's models only when it has a credential; the local
    // endpoint ignores the header, and overriding the key in the panel replaces it.
    expect(registered.get("custom-ninerouter")).toMatchObject({ apiKey: "no-key" });
  });

  it("skips a disabled endpoint and one without a fetched catalog", () => {
    const { runtime, registered } = fakeRuntime();
    expect(
      registerPiCustomProviders(runtime, [
        provider({ id: "off", enabled: false }),
        provider({ id: "cold", models: [] }),
      ]),
    ).toEqual([]);
    expect([...registered.keys()]).toEqual([]);
  });
});
