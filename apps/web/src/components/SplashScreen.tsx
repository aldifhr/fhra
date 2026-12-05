// FILE: SplashScreen.tsx
// Purpose: Render the branded startup face while the app is still booting a route or session.
// Layer: Shared app loading presentation

import { useEffect, useState } from "react";

import { FhraLoadingWordmark } from "~/components/FhraLoadingWordmark";
import { RouteInsetSurface } from "~/components/RouteInsetSurface";
import { useTranslation } from "~/i18n";
import { claimBootSplash, releaseBootSplash, scheduleBootSplashRelease } from "~/lib/bootSplash";

export function SplashScreen({
  errorMessage,
  onRetry,
}: {
  errorMessage?: string | null;
  onRetry?: (() => void) | null;
}) {
  const { t } = useTranslation();
  // On the app's first load the wordmark is already on screen: index.html painted it
  // before the bundle parsed, so this splash holds that one instead of painting a second
  // one here — which would blink it out at React's first commit and drop it into the
  // route inset. Later in-app loads paint their own.
  const [holdsStartupSplash, setHoldsStartupSplash] = useState(claimBootSplash);

  useEffect(() => {
    // A StrictMode remount runs this after the cleanup below, which re-arms the hold.
    claimBootSplash();
    return () => scheduleBootSplashRelease();
  }, []);

  useEffect(() => {
    if (!errorMessage) return;
    // The failure and its retry belong in the route surface: retire the startup face
    // rather than stacking the two.
    setHoldsStartupSplash(false);
    releaseBootSplash();
  }, [errorMessage]);

  const showRetry = Boolean(errorMessage && onRetry);

  return (
    // The shared route surface, so the splash sits in the same block as every other route
    // (under the rail layout's top band) and goes clear with whole-window glass.
    <RouteInsetSurface>
      <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center">
        {holdsStartupSplash ? null : (
          <div className="flex flex-col items-center gap-5 select-none">
            <FhraLoadingWordmark className="text-foreground" />

            {errorMessage ? (
              <div className="flex max-w-sm flex-col items-center gap-3 px-6 text-center">
                <span className="text-sm text-[var(--color-text-foreground-tertiary)]">
                  {errorMessage}
                </span>
                {showRetry ? (
                  <button
                    type="button"
                    className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-[var(--sidebar-accent)]"
                    onClick={onRetry ?? undefined}
                  >
                    {t("common:common_retry")}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </RouteInsetSurface>
  );
}
