import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from "electron";
import { DESKTOP_IPC_CHANNELS } from "./ipcChannels";
import type { DiagnosticsConsent } from "./diagnosticsConsent";
import type { ReliabilityReporter } from "./reliabilityReporter";

export function attachDiagnosticsIpc(
  consent: DiagnosticsConsent | null,
  reliability: ReliabilityReporter | null,
  trustedContents: () => WebContents | null,
): () => void {
  const channels = DESKTOP_IPC_CHANNELS.diagnostics;
  const ownsMainFrame = (event: IpcMainEvent | IpcMainInvokeEvent): boolean => {
    const contents = trustedContents();
    return Boolean(
      contents &&
      !contents.isDestroyed() &&
      event.sender === contents &&
      event.senderFrame === contents.mainFrame,
    );
  };
  const onTrackReliability = (event: IpcMainEvent, code: unknown): void => {
    if (ownsMainFrame(event)) reliability?.track({ code });
  };
  ipcMain.removeHandler(channels.getState);
  ipcMain.removeHandler(channels.setEnabled);
  ipcMain.removeAllListeners(channels.trackReliability);
  ipcMain.handle(channels.getState, (event) =>
    ownsMainFrame(event) && consent ? consent.getState() : { enabled: false },
  );
  ipcMain.handle(channels.setEnabled, (event, enabled: unknown) =>
    ownsMainFrame(event) && consent ? consent.setEnabled(enabled) : { enabled: false },
  );
  ipcMain.on(channels.trackReliability, onTrackReliability);
  return () => {
    ipcMain.removeHandler(channels.getState);
    ipcMain.removeHandler(channels.setEnabled);
    ipcMain.removeListener(channels.trackReliability, onTrackReliability);
  };
}
