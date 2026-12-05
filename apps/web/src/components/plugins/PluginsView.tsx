// FILE: PluginsView.tsx
// Purpose: The `/plugins` surface: connect third-party services, or browse the
//          plugins and skills each provider already exposes.
// Layer: Plugins UI route surface
// Exports: PluginsView

import { useState } from "react";

import { useTranslation } from "~/i18n";
import { cn } from "~/lib/utils";
import { COARSE_HIT_AREA_CLASS_NAME, FOCUS_RING_CLASS_NAME } from "~/touchTargetStyles";

import { PluginLibrary } from "../PluginLibrary";
import { McpConnectorsSettingsPanel } from "../settings/McpConnectorsSettingsPanel";

type PluginsTab = "connectors" | "providers";

function PluginsTabButton(props: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-10 items-center rounded-t-sm border-b-2 px-1 text-ui-lg font-medium transition-colors",
        FOCUS_RING_CLASS_NAME,
        COARSE_HIT_AREA_CLASS_NAME,
        props.active
          ? "border-foreground text-foreground"
          : "border-transparent text-muted-foreground hover:text-muted-foreground",
      )}
      aria-pressed={props.active}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}

export function PluginsView() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<PluginsTab>("connectors");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-8">
      <header className="min-w-0">
        <h1 className="text-xl font-medium tracking-tight text-foreground">
          {t("common:plugin_pluginsTab")}
        </h1>
        <p className="mt-1.5 max-w-xl text-ui leading-relaxed text-muted-foreground">
          {t("common:pluginsConnectDescription")}
        </p>
      </header>

      <div className="flex items-end gap-3 border-b border-border" role="tablist">
        <PluginsTabButton
          label={t("settings:connectors")}
          active={tab === "connectors"}
          onClick={() => setTab("connectors")}
        />
        <PluginsTabButton
          label={t("common:pluginsProvidersTab")}
          active={tab === "providers"}
          onClick={() => setTab("providers")}
        />
      </div>

      {tab === "connectors" ? (
        <McpConnectorsSettingsPanel active />
      ) : (
        <div className="pb-10">
          <PluginLibrary embedded />
        </div>
      )}
    </div>
  );
}
