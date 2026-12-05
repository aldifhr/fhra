// FILE: useAccount.ts
// Purpose: Local-only build: the Fhra cloud account feature is removed. This
// hook keeps the signed-out shape for the remaining local device/profile
// surfaces without making any account RPC.
// Layer: Web local-only compatibility hook.

import type {
  AccountAuthenticateOtpInput,
  AccountBeginSsoInput,
  AccountCompleteSsoInput,
  AccountDeleteInput,
  AccountMe,
  AccountSendOtpInput,
  AccountStatus,
  AccountUpdateProfileInput,
  AccountUploadAvatarInput,
} from "@fhra/contracts";
import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";

const LOCAL_ONLY_ERROR = "Account features are not available in this local-only build.";

export const ACCOUNT_STATUS_WRITE_KEY = ["account", "status-write"] as const;

function accountStatusQueryOptions() {
  return queryOptions({
    queryKey: ["account", "status", "local-only"] as const,
    queryFn: async (): Promise<AccountStatus> => ({ state: "signed-out" }),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

function unavailableMutation<TInput>() {
  return useMutation<never, Error, TInput>({
    mutationFn: async () => {
      throw new Error(LOCAL_ONLY_ERROR);
    },
  });
}

export function useAccount() {
  const statusQuery = useQuery(accountStatusQueryOptions());
  const status: AccountStatus = statusQuery.data ?? { state: "signed-out" };

  return {
    status,
    profileSyncEnabled: false,
    me: null as AccountMe | null,
    statusQuery,
    sendOtp: unavailableMutation<AccountSendOtpInput>(),
    authenticateOtp: unavailableMutation<AccountAuthenticateOtpInput>(),
    beginSso: unavailableMutation<AccountBeginSsoInput>(),
    completeSso: unavailableMutation<AccountCompleteSsoInput>(),
    cancelSso: async () => {
      throw new Error(LOCAL_ONLY_ERROR);
    },
    updateProfile: unavailableMutation<AccountUpdateProfileInput>(),
    uploadAvatar: unavailableMutation<AccountUploadAvatarInput>(),
    deleteAvatar: unavailableMutation<void>(),
    signOut: unavailableMutation<void>(),
    deleteAccount: unavailableMutation<AccountDeleteInput>(),
    openVerificationUrl: async () => {
      throw new Error(LOCAL_ONLY_ERROR);
    },
  } as const;
}
