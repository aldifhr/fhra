// FILE: useSkillsCatalog.ts
// Purpose: Shared Skills catalog data for Settings → Skills and the `/skills` library: grouped
//          skills, section order, and optimistic enable/disable toggles.
// Layer: Skills UI hook

import type { ServerSettings } from "@fhra/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import {
  providerDiscoveryQueryKeys,
  skillsCatalogQueryOptions,
} from "~/lib/providerDiscoveryReactQuery";
import { serverQueryKeys, serverSettingsQueryOptions } from "~/lib/serverReactQuery";
import { ensureNativeApi } from "~/nativeApi";
import {
  buildSettingsSkillGroups,
  buildSettingsSkillSectionsFromGroups,
  settingsSkillNameKey,
} from "../settings/skillsSettingsModel";

export function useSkillsCatalog() {
  const queryClient = useQueryClient();
  const catalogQuery = useQuery(skillsCatalogQueryOptions());
  const serverSettingsQuery = useQuery(serverSettingsQueryOptions());

  const disabledSkillNames = useMemo(
    () =>
      new Set(
        (serverSettingsQuery.data?.skills.disabled ?? []).map((name) => settingsSkillNameKey(name)),
      ),
    [serverSettingsQuery.data],
  );

  const skillGroups = useMemo(
    () => buildSettingsSkillGroups(catalogQuery.data?.skills ?? []),
    [catalogQuery.data?.skills],
  );
  const skillSections = useMemo(
    () => buildSettingsSkillSectionsFromGroups(skillGroups),
    [skillGroups],
  );

  const applySkillEnablePatch = useCallback(
    (skillNames: readonly string[], enabled: boolean) => {
      // Read through the query cache (not the render closure) so rapid toggles
      // build on each other instead of clobbering the previous patch.
      const latestSettings = queryClient.getQueryData<ServerSettings>(serverQueryKeys.settings());
      const currentDisabled = latestSettings?.skills.disabled ?? [...disabledSkillNames];
      const next = new Set(currentDisabled.map((name) => settingsSkillNameKey(name)));
      for (const skillName of skillNames) {
        const key = settingsSkillNameKey(skillName);
        if (enabled) {
          next.delete(key);
        } else {
          next.add(key);
        }
      }
      const disabled = [...next].toSorted();
      if (latestSettings) {
        // Optimistic flip; a failed patch invalidates back to the server state.
        queryClient.setQueryData(serverQueryKeys.settings(), {
          ...latestSettings,
          skills: { disabled },
        });
      }
      void ensureNativeApi()
        .server.updateSettings({ skills: { disabled } })
        .then((nextSettings) => {
          queryClient.setQueryData(serverQueryKeys.settings(), nextSettings);
          // Composer skill pickers are served filtered by these toggles.
          void queryClient.invalidateQueries({ queryKey: providerDiscoveryQueryKeys.all });
        })
        .catch(() => {
          void queryClient.invalidateQueries({ queryKey: serverQueryKeys.settings() });
        });
    },
    [disabledSkillNames, queryClient],
  );

  const setSkillEnabled = useCallback(
    (skillName: string, enabled: boolean) => applySkillEnablePatch([skillName], enabled),
    [applySkillEnablePatch],
  );

  return {
    catalogQuery,
    disabledSkillNames,
    skillGroups,
    skillSections,
    setSkillEnabled,
    setSkillsEnabled: applySkillEnablePatch,
    totalSkills: skillGroups.length,
    enabledSkills: skillGroups.filter((group) => !disabledSkillNames.has(group.key)).length,
  };
}
