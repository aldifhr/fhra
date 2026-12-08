// FILE: AppPluginsPanel.tsx
// Purpose: The Plugins tab of `/apps`: connect MCP servers, then browse the
//          plugins and skills each provider already exposes.
// Layer: Apps UI surface section
// Exports: AppPluginsPanel

import type { ReactNode } from "react";

import { useTranslation } from "~/i18n";
import { PluginLibrary } from "../PluginLibrary";
import { McpConnectorsSettingsPanel } from "../settings/McpConnectorsSettingsPanel";

function PanelSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="min-w-0">
        <h2 className="text-ui-lg font-medium text-foreground">{title}</h2>
        <p className="mt-1 max-w-2xl text-ui-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      {children}
    </section>
  );
}

export function AppPluginsPanel() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-10 pb-10">
      <PanelSection
        title={t("settings:connectors")}
        description={t("common:pluginsConnectDescription")}
      >
        <McpConnectorsSettingsPanel active />
      </PanelSection>
      <PanelSection
        title={t("common:pluginsProvidersTab")}
        description={t("workspace:apps_pluginsProvidersDescription")}
      >
        <PluginLibrary embedded />
      </PanelSection>
    </div>
  );
}
