import { useTranslation } from "~/i18n";
import { ensureHomeChatProject } from "../lib/chatProjects";
import { startContainerChat, type StartContainerChatResult } from "../lib/startContainerChat";
import { useWorkspacePathsStore } from "../workspacePathsStore";
import { type NewThreadNavigationOptions, useHandleNewThread } from "./useHandleNewThread";

export function useHandleNewChat() {
  const { t } = useTranslation();

  const homeDir = useWorkspacePathsStore((state) => state.homeDir);
  const chatWorkspaceRoot = useWorkspacePathsStore((state) => state.chatWorkspaceRoot);
  const { handleNewThread } = useHandleNewThread();

  const handleNewChat = async (options?: {
    fresh?: boolean;
    /** Prepare the draft only; the caller owns the route (the Home landing). */
    navigation?: NewThreadNavigationOptions;
  }): Promise<StartContainerChatResult> => {
    if (!homeDir) {
      return {
        ok: false,
        error: t("workspace:homeFolderIsNotAvailableYet"),
      };
    }

    return startContainerChat({
      ensureProjectId: () => ensureHomeChatProject({ homeDir, chatWorkspaceRoot }),
      handleNewThread,
      fresh: options?.fresh,
      ...(options?.navigation ? { navigation: options.navigation } : {}),
      errorLabel: t("chat:unableToPrepareANewChat"),
    });
  };

  return { handleNewChat };
}
