// FILE: CustomProvidersSettingsPanel.tsx
// Purpose: Settings → Providers → Custom providers. User-defined OpenAI-compatible
//          endpoints (BASE_URL, API key, model) with model discovery and a
//          connection test that runs on the server, never in the browser.
// Layer: Settings panel
// Exports: CustomProvidersSettingsPanel

import type {
  CustomProvider,
  CustomProviderModel,
  CustomProviderTestConnectionResult,
} from "@fhra/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { toastManager } from "~/components/ui/toast";
import { Loader2Icon } from "~/lib/icons";
import { providerDiscoveryQueryKeys } from "~/lib/providerDiscoveryReactQuery";
import { serverQueryKeys, serverSettingsQueryOptions } from "~/lib/serverReactQuery";
import { ensureNativeApi } from "~/nativeApi";

import { SettingsCard, SettingsRow, SettingsSectionShell } from "../SettingsPanelPrimitives";

type EditableKey = "name" | "baseUrl" | "apiKey" | "model" | "enabled" | "allowInsecureHttp";

interface ProbeState {
  readonly pending: "models" | "connection" | null;
  readonly result: CustomProviderTestConnectionResult | null;
  readonly error: string | null;
  readonly models: ReadonlyArray<CustomProviderModel>;
}

const EMPTY_PROBE: ProbeState = { pending: null, result: null, error: null, models: [] };

function slugifyName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return slug || "custom";
}

/** A new provider id that stays unique in the list the panel is editing. */
function nextProviderId(existing: ReadonlyArray<CustomProvider>, name: string): string {
  const base = `custom-${slugifyName(name)}`;
  const taken = new Set(existing.map((provider) => provider.id));
  if (!taken.has(base)) return base;
  for (let index = 2; ; index += 1) {
    const candidate = `${base}-${index}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function emptyProvider(existing: ReadonlyArray<CustomProvider>): CustomProvider {
  return {
    id: nextProviderId(existing, "endpoint"),
    name: "Custom endpoint",
    baseUrl: "",
    apiKey: "",
    model: "",
    models: [],
    enabled: true,
    allowInsecureHttp: false,
  };
}

const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The form offers the plaintext opt-in only where HTTPS is not already in use. */
function isPlainHttpBaseUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl.trim()).protocol === "http:";
  } catch {
    return false;
  }
}

function isLoopbackBaseUrl(baseUrl: string): boolean {
  try {
    return LOOPBACK_HOSTNAMES.has(new URL(baseUrl.trim()).hostname);
  } catch {
    return false;
  }
}

function providerStatusLabel(provider: CustomProvider): string {
  if (!provider.enabled) return "Disabled";
  if (!provider.baseUrl.trim()) return "Base URL missing";
  if (!provider.model.trim()) return "Model not chosen";
  return provider.models.length > 0 ? `${provider.models.length} models` : "Ready to test";
}

export function CustomProvidersSettingsPanel() {
  const queryClient = useQueryClient();
  const serverSettingsQuery = useQuery(serverSettingsQueryOptions());
  const providers = serverSettingsQuery.data?.customProviders ?? [];

  const [draft, setDraft] = useState<CustomProvider | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [probe, setProbe] = useState<ProbeState>(EMPTY_PROBE);
  const [saving, setSaving] = useState(false);

  const busy = probe.pending !== null || saving;

  const openEditor = (provider: CustomProvider, creating: boolean) => {
    setDraft(provider);
    setIsNew(creating);
    setProbe(EMPTY_PROBE);
  };

  const closeEditor = () => {
    setDraft(null);
    setIsNew(false);
    setProbe(EMPTY_PROBE);
  };

  const updateDraft = (patch: Partial<Pick<CustomProvider, EditableKey>>) => {
    setDraft((current) =>
      current
        ? { ...current, ...patch, models: patch.model === undefined ? current.models : [] }
        : current,
    );
    setProbe((current) => ({ ...current, result: null, error: null }));
  };

  const saveProviders = async (next: ReadonlyArray<CustomProvider>) => {
    setSaving(true);
    try {
      const api = ensureNativeApi();
      const settings = await api.server.updateSettings({
        customProviders: next.map((provider) => ({
          id: provider.id,
          name: provider.name.trim() || provider.id,
          baseUrl: provider.baseUrl.trim(),
          apiKey: provider.apiKey.trim(),
          model: provider.model.trim(),
          models: [...provider.models],
          enabled: provider.enabled,
          allowInsecureHttp: provider.allowInsecureHttp,
        })),
      });
      queryClient.setQueryData(serverQueryKeys.settings(), settings);
      // The picker reads models from the provider runtime, so a saved endpoint must
      // refetch the Pi catalog instead of showing the previous model list.
      await queryClient
        .invalidateQueries({ queryKey: providerDiscoveryQueryKeys.all })
        .catch(() => undefined);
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
  };

  const saveDraft = async () => {
    if (!draft) return;
    const trimmed = { ...draft, models: probe.models.length > 0 ? probe.models : draft.models };
    const next = isNew
      ? [...providers, trimmed]
      : providers.map((provider) => (provider.id === trimmed.id ? trimmed : provider));
    if (await saveProviders(next)) {
      toastManager.add({ type: "success", title: `Saved ${trimmed.name}` });
      closeEditor();
    }
  };

  const removeProvider = async (provider: CustomProvider) => {
    if (await saveProviders(providers.filter((entry) => entry.id !== provider.id))) {
      if (draft?.id === provider.id) closeEditor();
    }
  };

  const setEnabled = async (provider: CustomProvider, enabled: boolean) => {
    await saveProviders(
      providers.map((entry) => (entry.id === provider.id ? { ...entry, enabled } : entry)),
    );
  };

  const fetchModels = async () => {
    if (!draft) return;
    setProbe({ pending: "models", result: null, error: null, models: [] });
    try {
      const api = ensureNativeApi();
      const result = await api.provider.fetchCustomProviderModels({
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey,
        allowInsecureHttp: draft.allowInsecureHttp,
      });
      setProbe((current) => ({
        ...current,
        pending: null,
        models: result.models,
        result: {
          ok: true,
          detail: `Reached ${result.models.length} ${result.models.length === 1 ? "model" : "models"}.`,
          latencyMs: result.latencyMs,
          modelCount: result.models.length,
          models: result.models,
        },
      }));
      setDraft((current) =>
        current
          ? {
              ...current,
              models: result.models,
              model:
                current.model.trim() || (result.models[0] ? result.models[0].id : current.model),
            }
          : current,
      );
    } catch (cause) {
      setProbe({
        pending: null,
        models: [],
        result: null,
        error: cause instanceof Error ? cause.message : "Failed to fetch models.",
      });
    }
  };

  const testConnection = async () => {
    if (!draft) return;
    setProbe((current) => ({ ...current, pending: "connection", result: null, error: null }));
    try {
      const api = ensureNativeApi();
      const result = await api.provider.testCustomProviderConnection({
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey,
        model: draft.model,
        allowInsecureHttp: draft.allowInsecureHttp,
      });
      setProbe((current) => ({
        ...current,
        pending: null,
        result,
        error: null,
        models: result.models ?? current.models,
      }));
      const discovered = result.models;
      if (discovered && discovered.length > 0) {
        setDraft((current) => (current ? { ...current, models: discovered } : current));
      }
    } catch (cause) {
      setProbe({
        pending: null,
        models: [],
        result: null,
        error: cause instanceof Error ? cause.message : "Failed to test the connection.",
      });
    }
  };

  const modelsForDraft = probe.models.length > 0 ? probe.models : (draft?.models ?? []);

  return (
    <SettingsSectionShell title="Custom providers">
      <SettingsCard>
        <SettingsRow
          title="Custom OpenAI-compatible endpoints"
          description="Point Fhra at any OpenAI-compatible server — a hosted gateway or a local runtime such as Ollama, LM Studio, or vLLM. The server stores the base URL and API key and probes the endpoint itself."
          control={
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => openEditor(emptyProvider(providers), true)}
            >
              Add provider
            </Button>
          }
        />

        {providers.length === 0 && draft === null ? (
          <SettingsRow
            title="No custom providers yet"
            description="Add one to enter its BASE_URL and API key, fetch the models it serves, and test the connection before using it."
          />
        ) : null}

        {providers.map((provider) => (
          <SettingsRow
            key={provider.id}
            title={provider.name}
            description={provider.baseUrl || "No base URL set"}
            status={
              <span className="flex flex-wrap items-center gap-1.5">
                <span>{providerStatusLabel(provider)}</span>
                {provider.model ? (
                  <span className="rounded-sm bg-[var(--color-background-button-secondary)] px-1.5 py-0.5 text-ui-xs">
                    {provider.model}
                  </span>
                ) : null}
              </span>
            }
            control={
              <div className="flex items-center gap-2">
                <Switch
                  checked={provider.enabled}
                  disabled={busy}
                  aria-label={`Enable ${provider.name}`}
                  onCheckedChange={(checked) => void setEnabled(provider, Boolean(checked))}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => openEditor(provider, false)}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void removeProvider(provider)}
                >
                  Remove
                </Button>
              </div>
            }
          />
        ))}

        {draft ? (
          <div className="space-y-3 p-3" data-slot="custom-provider-editor">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-ui-xs text-muted-foreground">Name</span>
                <Input
                  value={draft.name}
                  size="sm"
                  disabled={busy}
                  onChange={(event) => updateDraft({ name: event.currentTarget.value })}
                />
              </label>
              <label className="space-y-1">
                <span className="text-ui-xs text-muted-foreground">Model</span>
                <Input
                  value={draft.model}
                  size="sm"
                  disabled={busy}
                  placeholder="Fetch models, or type the model id"
                  onChange={(event) => updateDraft({ model: event.currentTarget.value })}
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-ui-xs text-muted-foreground">BASE_URL</span>
                <Input
                  value={draft.baseUrl}
                  size="sm"
                  disabled={busy}
                  placeholder="https://api.example.com/v1"
                  spellCheck={false}
                  onChange={(event) => updateDraft({ baseUrl: event.currentTarget.value })}
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-ui-xs text-muted-foreground">API key</span>
                <Input
                  value={draft.apiKey}
                  size="sm"
                  type="password"
                  disabled={busy}
                  placeholder="Leave empty for a local endpoint without authentication"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => updateDraft({ apiKey: event.currentTarget.value })}
                />
              </label>
            </div>

            {isPlainHttpBaseUrl(draft.baseUrl) && !isLoopbackBaseUrl(draft.baseUrl) ? (
              <label className="flex items-start gap-2 rounded-md border border-[color:var(--color-border)] p-2">
                <Switch
                  checked={draft.allowInsecureHttp}
                  disabled={busy}
                  aria-label="Allow plaintext HTTP for this endpoint"
                  onCheckedChange={(checked) =>
                    updateDraft({ allowInsecureHttp: Boolean(checked) })
                  }
                />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-ui-sm">Allow plaintext HTTP</span>
                  <span className="block text-ui-xs text-muted-foreground">
                    This endpoint answers without TLS, so its API key is sent unencrypted. Keep it
                    on only for a server you own on a trusted network.
                  </span>
                </span>
              </label>
            ) : null}

            {modelsForDraft.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {modelsForDraft.slice(0, 40).map((model) => (
                  <Button
                    key={model.id}
                    variant={draft.model === model.id ? "secondary" : "outline"}
                    size="xs"
                    disabled={busy}
                    onClick={() => updateDraft({ model: model.id })}
                  >
                    {model.id}
                  </Button>
                ))}
              </div>
            ) : null}

            {probe.error ? (
              <p className="text-ui-sm text-destructive">{probe.error}</p>
            ) : probe.result ? (
              <p className={probe.result.ok ? "text-ui-sm" : "text-ui-sm text-destructive"}>
                {probe.result.ok ? "✓ " : ""}
                {probe.result.detail}
                {probe.result.latencyMs === undefined ? "" : ` (${probe.result.latencyMs} ms)`}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !draft.baseUrl.trim()}
                onClick={() => void fetchModels()}
              >
                {probe.pending === "models" ? (
                  <Loader2Icon className="size-3.5 animate-spin" />
                ) : null}
                {probe.pending === "models" ? "Fetching" : "Fetch models"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !draft.baseUrl.trim()}
                onClick={() => void testConnection()}
              >
                {probe.pending === "connection" ? (
                  <Loader2Icon className="size-3.5 animate-spin" />
                ) : null}
                {probe.pending === "connection" ? "Testing" : "Test connection"}
              </Button>
              <div className="ml-auto flex items-center gap-2">
                <Button variant="ghost" size="sm" disabled={busy} onClick={closeEditor}>
                  Cancel
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  disabled={busy || !draft.name.trim() || !draft.baseUrl.trim()}
                  onClick={() => void saveDraft()}
                >
                  {saving ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
                  Save provider
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </SettingsCard>
    </SettingsSectionShell>
  );
}
