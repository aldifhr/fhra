// FILE: dayGreeting.test.ts
// Purpose: Cover the local-hour bands that pick the blank-chat landing greeting.
// Layer: Web unit tests

import { describe, expect, it } from "vitest";

import { dayGreetingPhaseForHour, readDayGreetingPhase } from "./dayGreeting";

describe("dayGreetingPhaseForHour", () => {
  it.each([
    [5, "morning"],
    [8, "morning"],
    [11, "morning"],
    [12, "morning"],
    [16, "morning"],
    [17, "evening"],
    [21, "evening"],
    [23, "evening"],
    [0, "evening"],
    [4, "evening"],
  ] as const)("maps hour %i to %s", (hour, phase) => {
    expect(dayGreetingPhaseForHour(hour)).toBe(phase);
  });

  it("wraps hours outside the clock", () => {
    expect(dayGreetingPhaseForHour(29)).toBe("morning");
    expect(dayGreetingPhaseForHour(-1)).toBe("evening");
  });
});

describe("readDayGreetingPhase", () => {
  it("reads the local hour of the given instant", () => {
    expect(readDayGreetingPhase(new Date(2026, 0, 1, 7, 30))).toBe("morning");
    expect(readDayGreetingPhase(new Date(2026, 0, 1, 19, 30))).toBe("evening");
    expect(readDayGreetingPhase(new Date(2026, 0, 1, 2, 30))).toBe("evening");
  });
});
