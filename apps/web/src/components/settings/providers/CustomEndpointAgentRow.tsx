// FILE: CustomEndpointAgentRow.tsx
// Purpose: One entry from Settings → Providers → Custom providers in the Agents list:
//          its own name, setup status, config docs, and enable switch.
// Layer: Settings UI
// Exports: CustomEndpointAgentRow

import type { CustomProvider, ServerProviderStatus } from "@fhra/contracts";

import { useTranslation } from "~/i18n";
import { providerSetupStatusLabel } from "~/lib/providerSetupStatus";
import { cn } from "~/lib/utils";
import {
  SETTINGS_CARD_ROW_CLASS_NAME,
  SETTINGS_CARD_ROW_TITLE_CLASS_NAME,
} from "~/settingsPanelStyles";

import { ProviderIcon } from "../../ProviderIcon";
import { Switch } from "../../ui/switch";
import { ProviderSetupGuideButton } from "./ProviderDocsLinks";

/**
 * One endpoint beside the agent runtimes, switched on. An endpoint is not a CLI, so
 * the row keeps only what applies to it: the entry's own name, the setup its
 * connection needs, and the switch that takes it out of the picker and the Agents list.
 */
export function CustomEndpointAgentRow(props: {
  endpoint: CustomProvider;
  /** The endpoint's own status; missing until the server reports or reconciliation. */
  status: ServerProviderStatus | undefined;
  statusReconciled: boolean;
  enablementDisabled: boolean;
  /** Settings → Providers → Custom providers docs for this endpoint's fields. */
  configDocsHref: string;
  onEnabledChange: (enabled: boolean) => void;
}) {
  const { t } = useTranslation();
  const title = props.endpoint.name.trim() || props.endpoint.id;

  return (
    <div data-slot="settings-row" className={cn(SETTINGS_CARD_ROW_CLASS_NAME, "relative")}>
      <div className="flex items-center gap-2.5">
        {/* The drag handle sorts a provider, so an endpoint holds its place with a spacer. */}
        <span aria-hidden="true" className="size-6 shrink-0" />
        <ProviderIcon provider="customEndpoint" className="size-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className={cn(SETTINGS_CARD_ROW_TITLE_CLASS_NAME, "truncate")}>{title}</div>
          <div className="break-words text-ui-sm text-muted-foreground">
            {providerSetupStatusLabel(
              { status: props.status, reconciled: props.statusReconciled, disabled: false },
              t,
            )}
          </div>
        </div>
        <ProviderSetupGuideButton title={title} href={props.configDocsHref} size="xs" />
        <Switch
          checked
          disabled={props.enablementDisabled}
          onCheckedChange={(checked) => {
            if (!checked) props.onEnabledChange(false);
          }}
          aria-label={t("settings:disableProvider", { provider: title })}
        />
      </div>
    </div>
  );
}
