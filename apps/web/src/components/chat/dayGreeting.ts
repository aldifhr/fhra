// FILE: dayGreeting.ts
// Purpose: Pick the greeting that matches the user's local hour, and keep it current while
//          the empty-landing face sits open across a boundary.
// Layer: Chat presentation logic

import { useEffect, useState } from "react";

export type DayGreetingPhase = "morning" | "evening";

/** Local hour (0–23) to the greeting band. 5–16 morning, 17–4 evening. */
export function dayGreetingPhaseForHour(hour: number): DayGreetingPhase {
  const normalized = ((Math.trunc(hour) % 24) + 24) % 24;
  return normalized >= 5 && normalized < 17 ? "morning" : "evening";
}

export function readDayGreetingPhase(now: Date = new Date()): DayGreetingPhase {
  return dayGreetingPhaseForHour(now.getHours());
}

/** A minute is fine-grained enough for an hour boundary and cheap next to the transcript. */
const PHASE_REFRESH_MS = 60_000;

/** Re-renders at most once a minute, and only when the band actually changes. */
export function useDayGreetingPhase(): DayGreetingPhase {
  const [phase, setPhase] = useState<DayGreetingPhase>(readDayGreetingPhase);

  useEffect(() => {
    const timer = window.setInterval(() => setPhase(readDayGreetingPhase()), PHASE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  return phase;
}
