// FILE: bootTranslator.ts
// Purpose: Minimal synchronous translator for pre-React bootstrap screens so
//          `bootstrap.ts` does not pull the full localization catalog (~474 KB)
//          into the initial entry bundle.
// Layer: Web bootstrap i18n bridge
// Exports: registerBootTranslator, t

const BOOT_FALLBACK_MESSAGES: Readonly<Record<string, string>> = {
  "common:signedOutFhra": "Signed out · Fhra",
  "common:sessionClosed": "Session closed",
  "common:thisBrowserNoLongerControlsFhra": "This browser no longer controls Fhra.",
  "common:theSessionAndItsLiveConnectionsWereRevokedTo":
    "The session and its live connections were revoked. To reconnect, generate a fresh pairing link from an active owner session and open it in this browser.",
  "common:pairingFailedFhra": "Pairing failed · Fhra",
  "common:securePairingInterrupted": "Secure pairing interrupted",
  "common:thisPairingLinkCouldNotBeUsed": "This pairing link could not be used.",
  "common:theLinkMayBeIncompleteExpiredOrAlreadyUsed":
    "The link may be incomplete, expired, or already used. Generate a new pairing link from the Fhra server and try again.",
  "common:common_retry": "Retry",
  "common:connectionUnavailable": "Connection unavailable",
  "common:connectionUnavailableFhra": "Connection unavailable · Fhra",
  "common:fhraCouldNotStart": "Fhra couldn't start",
  "common:fhraCouldNotReachThisComputer": "Fhra couldn't reach this computer.",
  "common:fhraCouldNotOpenThisWorkspace": "Fhra couldn't open this workspace.",
  "common:theComputerMayBeOfflineOrAsleep":
    "The computer may be offline, asleep, or on a network Fhra can't reach.",
  "common:itMayBeOfflineOrAsleep": "It may be offline, asleep, or on a network Fhra can't reach.",
  "common:technicalDetails": "Technical details",
  "common:returnToThisComputer": "Return to this computer",
  "common:ifRetryKeepsFailing":
    "If Retry keeps failing, return to this computer and check that it is still online.",
};

type BootTranslator = (message: string) => string;

let registeredTranslator: BootTranslator | null = null;

/** Registers the full `~/i18n` translator once the main application bundle initializes. */
export function registerBootTranslator(translator: BootTranslator): void {
  registeredTranslator = translator;
}

/** Translates a pre-React bootstrap message using live i18n if loaded, else the English fallback. */
export function t(message: string): string {
  if (registeredTranslator !== null) {
    return registeredTranslator(message);
  }
  return BOOT_FALLBACK_MESSAGES[message] ?? message;
}
