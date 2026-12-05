// Purpose: Shows the Remote diagnostics choice through the desktop bridge.
// Beta crash diagnostics and Stable collection are separate and untouched.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { diagnosticsBridge, diagnosticsConsentQueryOptions } from "~/lib/diagnosticsConsent";
import { SettingsRow, SettingsSection } from "./SettingsPanelPrimitives";
import { Switch } from "~/components/ui/switch";
import { Button } from "~/components/ui/button";
import { IS_REMOTE_DESKTOP } from "~/branding";
import { useTranslation } from "~/i18n";

// Keep the persisted choice visible while reads or writes fail.
export function DiagnosticsSettingsPanel() {
  const { t } = useTranslation();
  const bridge = diagnosticsBridge();
  const client = useQueryClient();
  const consent = diagnosticsConsentQueryOptions(bridge);
  const state = useQuery(consent);
  const change = useMutation({
    mutationFn: (enabled: boolean) => bridge!.setEnabled(enabled),
    onSuccess: (value) => client.setQueryData(consent.queryKey, value),
  });
  if (!bridge || !IS_REMOTE_DESKTOP) return null;
  const title = t("settings:diagnosticsShareTitle");
  return (
    <SettingsSection title="settings:diagnosticsPrivacyTitle">
      <SettingsRow
        title={title}
        description={t("settings:diagnosticsDescription")}
        control={
          <Switch
            aria-label={title}
            checked={state.data?.enabled ?? false}
            disabled={state.isPending || state.isError || change.isPending}
            onCheckedChange={(checked) => change.mutate(Boolean(checked))}
          />
        }
        status={
          state.isError ? (
            <Button variant="outline" size="sm" onClick={() => void state.refetch()}>
              {t("settings:diagnosticsRetryLoad")}
            </Button>
          ) : change.isError ? (
            t("settings:diagnosticsSaveError")
          ) : (
            t("settings:diagnosticsDisableDescription")
          )
        }
      />
    </SettingsSection>
  );
}
