import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { ProviderListModelsResult } from "./providerDiscovery";

const decodeModels = Schema.decodeUnknownSync(ProviderListModelsResult);

describe("ProviderListModelsResult", () => {
  it.each([
    { roles: [{ name: "smol", model: "upstream/model", thinkingLevel: "high" }] },
    { roles: [{ name: "", model: null, thinkingLevel: "retired-level" }] },
    { roles: "invalid legacy roles" },
    { roles: null },
  ])("strips legacy roles without discarding model metadata: %j", ({ roles }) => {
    const catalog = {
      models: [
        {
          slug: "upstream/model",
          name: "Model",
          upstreamProviderId: "upstream",
          supportedReasoningEfforts: [{ value: "high", label: "High" }],
        },
      ],
      source: "omp-cli",
      cached: true,
      degraded: true,
    };

    expect(decodeModels({ ...catalog, roles })).toEqual(catalog);
  });

  it("still rejects an invalid model catalog when legacy roles are present", () => {
    expect(() => decodeModels({ models: "invalid", roles: [] })).toThrow();
  });

  it("carries per-model credential readiness and rejects unknown states", () => {
    const base = { slug: "openai-codex/gpt-5.6", name: "GPT-5.6" };
    expect(decodeModels({ models: [base] }).models[0]?.credentialStatus).toBeUndefined();
    expect(
      decodeModels({
        models: [{ ...base, credentialStatus: "missing", credentialHint: "Sign in to Pi." }],
      }).models[0],
    ).toMatchObject({ credentialStatus: "missing", credentialHint: "Sign in to Pi." });
    expect(() => decodeModels({ models: [{ ...base, credentialStatus: "expired" }] })).toThrow();
  });
});
