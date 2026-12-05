// FILE: useOnboarding.ts
// Purpose: Mark the startup dialog gate settled once the beta welcome sheet is resolved.
//          The first-run welcome tour was removed; announcements and the app tour still
//          wait for this gate so their dialogs do not stack on the beta welcome.
// Layer: Web hook

import { useEffect } from "react";

import { useOnboardingDialogStore } from "./onboardingDialogStore";

export function useOnboardingStartupGate(): void {
  const markStartupGateSettled = useOnboardingDialogStore((store) => store.markStartupGateSettled);
  const betaWelcomePending = useOnboardingDialogStore((store) => store.betaWelcomePending);

  useEffect(() => {
    if (betaWelcomePending) return;
    markStartupGateSettled();
  }, [betaWelcomePending, markStartupGateSettled]);
}
