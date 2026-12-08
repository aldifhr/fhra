import { readExecutionContext } from "./lib/hosts/executionContext";
import { readWorkspaceFrame, workspaceRoute } from "./lib/hosts/workspaceFrame";
import {
  addWorkspaceSession,
  parseWorkspaceHost,
  restoreWorkspaceSessions,
} from "./lib/hosts/workspaceSessions";
import { clearLegacyActiveHost, readLegacyActiveHost } from "./lib/hosts/activeHost";
import { readVerifiedControllerForRecovery } from "./lib/hosts/controllerRecovery";
// FILE: bootstrap.ts
// Purpose: Completes synchronous renderer storage migration before any app store can hydrate.

import "./storageOriginMigration";

import { migrateLocalComposerImageBlobs } from "./lib/composerImageBlobStore";
import {
  bootstrapExecutionContext,
  prefetchLocalStartupStreams,
} from "./lib/hosts/connectionClients";
import { readSidebarUiState } from "./components/Sidebar.uiState";
import { deactivateHost } from "./lib/hosts/activeHost";
import { bootstrapSignedOutScreen } from "./authSignedOut";
import { bootstrapPairingSession } from "./pairingBootstrap";
import { releaseBootSplash } from "./lib/bootSplash";
import { renderConnectionUnavailableScreen } from "./connectionUnavailableScreen";

// Starts downloading and V8-compiling the post-connect boot chunks + CSS while
// `bootstrapExecutionContext()` waits for the backend WebSocket handshake.
function preloadBootAssets(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="fhra-boot-preload"]');
  if (!meta?.content) return;
  let manifest: { js?: unknown; css?: unknown };
  try {
    manifest = JSON.parse(meta.content) as { js?: unknown; css?: unknown };
  } catch {
    return;
  }
  const head = document.head;
  if (!head) return;
  const fragment = document.createDocumentFragment();
  if (Array.isArray(manifest.css)) {
    for (const href of manifest.css) {
      if (typeof href !== "string") continue;
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "style";
      link.crossOrigin = "";
      link.href = href;
      fragment.append(link);
    }
  }
  if (Array.isArray(manifest.js)) {
    for (const href of manifest.js) {
      if (typeof href !== "string") continue;
      const link = document.createElement("link");
      link.rel = "modulepreload";
      link.crossOrigin = "";
      link.href = href;
      fragment.append(link);
    }
  }
  head.append(fragment);
}

// The thread the app prefetches at startup: only a direct route to the remembered thread.
// `/` is the Home landing now, so it must not warm the last-visited thread.
function readStartupThreadId(): string | null {
  const remembered = readSidebarUiState().lastThreadRoute?.threadId?.trim();
  if (!remembered) return null;
  // The desktop app uses hash history: no hash yet is the root route.
  const usesHashHistory = !/^https?:$/.test(window.location.protocol);
  const path = usesHashHistory
    ? window.location.hash.startsWith("#/")
      ? window.location.hash.slice(1).split("?")[0]
      : "/"
    : window.location.pathname;
  return path === `/${remembered}` ? remembered : null;
}

// The signed-out and pairing screens replace the app root without mounting React, so no
// route splash ever retires the wordmark index.html paints: they retire it themselves.
if (bootstrapSignedOutScreen()) {
  releaseBootSplash();
} else {
  void bootstrapPairingSession().then((result) => {
    if (result === "not-pairing") {
      let executionContextReady = false;
      const executionContextPromise = bootstrapExecutionContext().then(() => {
        executionContextReady = true;
      });
      preloadBootAssets();
      // Evaluate pure, stateless stylesheets and UI libraries in small yielded
      // slices while waiting for the backend handshake so `whenBackendReady` /
      // WebSocket connect and `import("./main")` never stall behind one big task.
      const yieldToMain = () =>
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, 0);
        });
      void (async () => {
        for (const warm of [
          () => import("./bootWarmupCss"),
          () => import("./bootWarmupCore"),
          () => import("./bootWarmupRouter"),
        ]) {
          if (executionContextReady) return;
          try {
            await warm();
          } catch {
            return;
          }
          await yieldToMain();
        }
      })();
      return executionContextPromise
        .then(() => {
          if (!readWorkspaceFrame()) {
            restoreWorkspaceSessions();
            const legacy = readLegacyActiveHost();
            if (legacy) {
              const host = parseWorkspaceHost(legacy);
              let route = "/settings?section=connections";
              if (
                host &&
                readExecutionContext()?.controller.capabilities.remoteConnections === true
              ) {
                addWorkspaceSession(host);
                const path =
                  window.location.hash.slice(1) ||
                  window.location.pathname + window.location.search;
                route = workspaceRoute(host.executionScope.environmentId, path);
              }
              window.history.replaceState(
                {},
                "",
                window.location.protocol === "file:" ? `#${route}` : route,
              );
              clearLegacyActiveHost();
            } else {
              prefetchLocalStartupStreams(readStartupThreadId());
            }
          }
          return migrateLocalComposerImageBlobs();
        })
        .then(() => import("./main"))
        .catch((error: unknown) => {
          readWorkspaceFrame()?.fail(
            error instanceof Error ? error.message : "This computer is unavailable.",
          );
          renderConnectionUnavailableScreen({
            label:
              readWorkspaceFrame()?.host.hostName ??
              readVerifiedControllerForRecovery()?.label ??
              null,
            detail:
              error instanceof Error ? error.message : "The execution host could not be verified.",
            onReturn: deactivateHost,
            onRetry: () => window.location.reload(),
          });
        });
    } else {
      // Redirecting to the paired host, or showing the pairing failure screen.
      releaseBootSplash();
    }
  });
}
