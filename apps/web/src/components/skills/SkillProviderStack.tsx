// FILE: SkillProviderStack.tsx
// Purpose: Overlapping provider badges for one canonical skill, shared by Settings → Skills and
//          the `/skills` library.
// Layer: Skills UI component

import type { ProviderKind } from "@fhra/contracts";
import { useTranslation } from "~/i18n";

import { ProviderIcon } from "../ProviderIcon";
import { providerDisplayName } from "../settings/skillsSettingsModel";

export function SkillProviderStack({ providers }: { providers: ReadonlyArray<ProviderKind> }) {
  const { t } = useTranslation();

  if (providers.length === 0) {
    return null;
  }

  const label = providers.map(providerDisplayName).join(", ");
  const stackLabel = t("settings:provider", {
    value0: providers.length === 1 ? t("common:copy") : t("settings:copies"),
    value1: label,
  });
  return (
    <span
      className="inline-flex shrink-0 items-center -space-x-1"
      aria-label={stackLabel}
      title={stackLabel}
    >
      {providers.map((provider) => (
        <span
          key={provider}
          className="inline-flex size-4 items-center justify-center rounded-full border border-background bg-background"
        >
          <ProviderIcon provider={provider} className="size-3" />
        </span>
      ))}
    </span>
  );
}
