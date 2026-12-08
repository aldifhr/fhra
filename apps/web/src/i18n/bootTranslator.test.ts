import { describe, expect, it } from "vitest";
import commonCatalog from "../../../../packages/shared/src/locales/en/common.json";

import { t as bootTranslate } from "./bootTranslator";

const EXPECTED_KEYS = [
  "signedOutFhra",
  "sessionClosed",
  "thisBrowserNoLongerControlsFhra",
  "theSessionAndItsLiveConnectionsWereRevokedTo",
  "pairingFailedFhra",
  "securePairingInterrupted",
  "thisPairingLinkCouldNotBeUsed",
  "theLinkMayBeIncompleteExpiredOrAlreadyUsed",
  "common_retry",
  "connectionUnavailable",
  "connectionUnavailableFhra",
  "fhraCouldNotStart",
  "fhraCouldNotReachThisComputer",
  "fhraCouldNotOpenThisWorkspace",
  "theComputerMayBeOfflineOrAsleep",
  "itMayBeOfflineOrAsleep",
  "technicalDetails",
  "returnToThisComputer",
  "ifRetryKeepsFailing",
] as const;

describe("bootTranslator", () => {
  it("keeps bootstrap English fallback copy in sync with the shared common catalog", () => {
    for (const key of EXPECTED_KEYS) {
      expect(bootTranslate(`common:${key}`)).toBe(commonCatalog[key]);
    }
  });
});
