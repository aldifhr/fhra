// FILE: EmptyLandingGreeting.tsx
// Purpose: Greet the user by local time above the blank-chat wordmark, with the hour's sun
//          or moon mark and a soft halo that shifts warm to cool across the day.
// Layer: Chat presentation
// Depends on: dayGreeting's phase hook, the shared icon set, and the chat locale.

import type { CSSProperties, ComponentType, SVGProps } from "react";

import { useTranslation } from "~/i18n";
import { MoonIcon, SunIcon } from "~/lib/icons";

import { useDayGreetingPhase, type DayGreetingPhase } from "./dayGreeting";

const GREETING_KEY: Record<DayGreetingPhase, string> = {
  morning: "chat:emptyLandingGreeting_morning",
  evening: "chat:emptyLandingGreeting_evening",
};

// Warm ink for daylight, cool ink after dark. Both read against the light and dark themes
// because the label stays on the muted foreground token and only the mark takes the hue.
const PHASE_INK: Record<DayGreetingPhase, string> = {
  morning: "var(--color-amber-500)",
  evening: "var(--color-indigo-400)",
};

type GreetingIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number | string }>;

const PHASE_ICON: Record<DayGreetingPhase, GreetingIcon> = {
  morning: SunIcon as GreetingIcon,
  evening: MoonIcon as GreetingIcon,
};

export function EmptyLandingGreeting() {
  const { t } = useTranslation();
  const phase = useDayGreetingPhase();
  const ink = PHASE_INK[phase];
  const Icon = PHASE_ICON[phase];

  return (
    <div className="relative flex items-center gap-2 select-none">
      <span aria-hidden className="relative flex size-4 shrink-0 items-center justify-center">
        <span
          className="empty-landing-greeting__halo absolute size-12 rounded-full blur-md"
          style={
            {
              "--greeting-ink": ink,
            } as CSSProperties
          }
        />
        <Icon className="relative size-4" strokeWidth={1.6} style={{ color: ink }} />
      </span>
      <p className="text-ui-sm font-medium tracking-[0.18em] text-muted-foreground uppercase">
        {t(GREETING_KEY[phase])}
      </p>
    </div>
  );
}
