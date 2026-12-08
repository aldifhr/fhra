// FILE: useProfileIdentity.ts
// Purpose: Local-only profile identity. Name, handle, color and avatar come
// from this device's storage; no Fhra account, profile sync, or avatar upload.
// Layer: web profile feature.

import { deriveInitials } from "@fhra/profile-ui/formatting";
import { useProfileAvatarColor } from "./useProfileAvatarColor";
import { useProfileAvatarImage } from "./useProfileAvatarImage";
import { useProfileHandle } from "./useProfileHandle";
import { useProfileName } from "./useProfileName";

export interface ProfileIdentityDraft {
  readonly name: string;
  readonly handle: string;
  readonly avatarColor: string;
  readonly avatarImage: string | null;
}

export function useProfileIdentity(defaults: { name: string; handle: string }) {
  const { name, setName } = useProfileName(defaults.name);
  const { handle, setHandle } = useProfileHandle(defaults.handle);
  const { color: avatarColor, setColor } = useProfileAvatarColor();
  const { image: avatarImage, setImage } = useProfileAvatarImage();

  const save = async (next: ProfileIdentityDraft): Promise<void> => {
    setName(next.name);
    setHandle(next.handle);
    setColor(next.avatarColor);
    setImage(next.avatarImage);
  };

  return {
    name,
    initials: deriveInitials(name),
    handle,
    avatarColor,
    avatarImage,
    ssoImage: null,
    accountProfile: null,
    canEdit: true,
    save,
    uploadAvatarPhoto: async () => {
      throw new Error("Account avatar uploads are unavailable in this local-only build.");
    },
    removeUploadedAvatar: async () => {
      throw new Error("Account avatar uploads are unavailable in this local-only build.");
    },
  } as const;
}
