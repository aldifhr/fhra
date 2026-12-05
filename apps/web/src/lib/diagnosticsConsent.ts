import type { DesktopBridge, ReliabilityCode } from "@fhra/contracts";
import { readWorkspaceFrame } from "./hosts/workspaceFrame";

/** Only trusted app workspace frames may use the controlling window's diagnostics choice. */
export function diagnosticsBridge(): DesktopBridge["diagnostics"] {
  try {
    if (typeof window === "undefined") return undefined;
    return readWorkspaceFrame()
      ? window.parent.desktopBridge?.diagnostics
      : window.desktopBridge?.diagnostics;
  } catch {
    return undefined;
  }
}

export function diagnosticsConsentQueryOptions(bridge: DesktopBridge["diagnostics"]) {
  return {
    queryKey: ["desktop", "diagnostics-consent"] as const,
    queryFn: (): Promise<{ enabled: boolean }> => bridge!.getState(),
    enabled: !!bridge,
    retry: false,
  };
}

export function reportDiagnosticsIssue(code: ReliabilityCode): void {
  try {
    diagnosticsBridge()?.trackReliability(code);
  } catch {
    // Diagnostics never changes the operation it observes.
  }
}
