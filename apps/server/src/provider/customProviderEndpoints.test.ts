import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
  normalizeCustomProviderBaseUrl,
  readCustomProviderModelCatalog,
  testCustomProviderConnection,
} from "./customProviderEndpoints";

const encoder = new TextEncoder();

function jsonResponse(value: unknown, status = 200) {
  return {
    status,
    headers: new Headers({ "content-type": "application/json" }),
    body: encoder.encode(JSON.stringify(value)),
    url: "https://api.example.com/v1/models",
  };
}

const probe: typeof testCustomProviderConnection = (input, options) =>
  testCustomProviderConnection(input, options);

function runProbe(
  input: Parameters<typeof testCustomProviderConnection>[0],
  options: Parameters<typeof testCustomProviderConnection>[1],
) {
  return Effect.runPromise(probe(input, options));
}

describe("normalizeCustomProviderBaseUrl", () => {
  it("keeps an absolute http(s) base URL and drops a trailing slash", () => {
    expect(normalizeCustomProviderBaseUrl(" https://api.example.com/v1/ ")).toBe(
      "https://api.example.com/v1",
    );
    expect(normalizeCustomProviderBaseUrl("http://127.0.0.1:11434/v1")).toBe(
      "http://127.0.0.1:11434/v1",
    );
  });

  it("recovers the base from a pasted endpoint path", () => {
    expect(normalizeCustomProviderBaseUrl("https://api.example.com/v1/chat/completions")).toBe(
      "https://api.example.com/v1",
    );
    expect(normalizeCustomProviderBaseUrl("https://api.example.com/v1/models")).toBe(
      "https://api.example.com/v1",
    );
  });

  it("refuses credentials, queries, fragments and non-http schemes", () => {
    expect(normalizeCustomProviderBaseUrl("https://user:pass@api.example.com/v1")).toBeUndefined();
    expect(normalizeCustomProviderBaseUrl("https://api.example.com/v1?key=1")).toBeUndefined();
    expect(normalizeCustomProviderBaseUrl("https://api.example.com/v1#x")).toBeUndefined();
    expect(normalizeCustomProviderBaseUrl("file:///etc/passwd")).toBeUndefined();
    expect(normalizeCustomProviderBaseUrl("api.example.com/v1")).toBeUndefined();
    expect(normalizeCustomProviderBaseUrl("")).toBeUndefined();
  });
});

describe("readCustomProviderModelCatalog", () => {
  it("reads ids and display names, dropping malformed rows", () => {
    expect(
      readCustomProviderModelCatalog({
        object: "list",
        data: [
          { id: "gpt-4o-mini", name: "GPT-4o mini" },
          { id: "qwen3", display_name: "Qwen 3" },
          { id: "  " },
          { name: "no id" },
          "not-a-model",
          null,
        ],
      }),
    ).toEqual([
      { id: "gpt-4o-mini", name: "GPT-4o mini" },
      { id: "qwen3", name: "Qwen 3" },
    ]);
  });

  it("answers an empty catalog for a non-list body", () => {
    expect(readCustomProviderModelCatalog(null)).toEqual([]);
    expect(readCustomProviderModelCatalog({ data: "nope" })).toEqual([]);
  });
});

describe("testCustomProviderConnection", () => {
  it("reports the catalog when no model is chosen", async () => {
    const result = await runProbe(
      { baseUrl: "https://api.example.com/v1", apiKey: "sk-test" },
      {
        request: async (request) => {
          expect(request.url).toBe("https://api.example.com/v1/models");
          expect(request.headers).toEqual({ authorization: "Bearer sk-test" });
          return jsonResponse({ data: [{ id: "gpt-4o-mini" }, { id: "qwen3" }] });
        },
      },
    );
    expect(result).toMatchObject({ ok: true, modelCount: 2 });
    expect(result.detail).toContain("2 models");
  });

  it("proves the chosen model with one-token completion", async () => {
    const calls: string[] = [];
    const result = await runProbe(
      { baseUrl: "https://api.example.com/v1", apiKey: "sk-test", model: "qwen3" },
      {
        request: async (request) => {
          const url = String(request.url);
          calls.push(url);
          return url.endsWith("/models")
            ? jsonResponse({ data: [{ id: "qwen3" }] })
            : jsonResponse({ choices: [{ message: { content: "" } }] });
        },
      },
    );
    expect(calls).toEqual([
      "https://api.example.com/v1/models",
      "https://api.example.com/v1/chat/completions",
    ]);
    expect(result).toMatchObject({ ok: true, modelCount: 1 });
    expect(result.detail).toContain("qwen3");
  });

  it("keeps a failed probe a result instead of an error", async () => {
    const result = await runProbe(
      { baseUrl: "https://api.example.com/v1", apiKey: "sk-wrong" },
      { request: async () => jsonResponse({ error: "unauthorized" }, 401) },
    );
    expect(result).toMatchObject({ ok: false });
    expect(result.detail).toContain("API key");
  });

  it("refuses a model the endpoint does not list", async () => {
    const result = await runProbe(
      { baseUrl: "https://api.example.com/v1", model: "missing" },
      { request: async () => jsonResponse({ data: [{ id: "qwen3" }] }) },
    );
    expect(result).toMatchObject({ ok: false, modelCount: 1 });
    expect(result.detail).toContain("missing");
  });

  it("refuses plain HTTP to a remote host until the endpoint opts in", async () => {
    let requested = false;
    const blocked = await runProbe(
      { baseUrl: "http://43.133.32.206:20128/v1", apiKey: "sk-test" },
      {
        request: async () => {
          requested = true;
          return jsonResponse({ data: [{ id: "qwen3" }] });
        },
      },
    );
    expect(requested).toBe(false);
    expect(blocked.ok).toBe(false);
    expect(blocked.detail).toContain("plaintext HTTP");

    const allowed = await runProbe(
      {
        baseUrl: "http://43.133.32.206:20128/v1",
        apiKey: "sk-test",
        allowInsecureHttp: true,
      },
      {
        request: async (request) => {
          expect(request.policy.allowPlainHttpOrigins).toEqual(["http://43.133.32.206:20128"]);
          return jsonResponse({ data: [{ id: "qwen3" }] });
        },
      },
    );
    expect(allowed).toMatchObject({ ok: true, modelCount: 1 });
  });

  it("keeps loopback HTTP reachable without the opt-in", async () => {
    const result = await runProbe(
      { baseUrl: "http://127.0.0.1:11434/v1" },
      {
        request: async (request) => {
          expect(request.policy).toMatchObject({ allowLoopbackHttp: true });
          expect(request.policy.allowPlainHttpOrigins).toBeUndefined();
          return jsonResponse({ data: [{ id: "llama3" }] });
        },
      },
    );
    expect(result).toMatchObject({ ok: true, modelCount: 1 });
  });

  it("reports a base URL it cannot parse without a request", async () => {
    let requested = false;
    const result = await runProbe(
      { baseUrl: "api.example.com" },
      {
        request: async () => {
          requested = true;
          return jsonResponse({ data: [] });
        },
      },
    );
    expect(requested).toBe(false);
    expect(result.ok).toBe(false);
  });
});
