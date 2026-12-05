# Session lifecycle

A session is owned by one running turn at a time. It starts idle, runs, may wait
for an approval, and ends completed, failed or cancelled. A finished or
cancelled session never resumes; a new turn is a new run, not a revival.

## Domain

### A session has a phase and two counters

**started** counts the runs the session began. **settled** counts the runs that
reached an end. A live run is the difference between them.

```quint
type Phase = Idle | Running | AwaitingApproval | Completed | Failed | Cancelled
type Session = { phase: Phase, started: int, settled: int }
```

### A new session has run nothing

```quint
pure val initial: Session = { phase: Idle, started: 0, settled: 0 }
```

### A run is live while the session is running or waiting for an approval

```quint
pure def isLive(p: Phase): bool = p == Running or p == AwaitingApproval
```

## Story: Run a turn

> As a user, I want to start a turn and see it run to an end, so that I know
> when the session is free again.

### Only an idle session starts a run

Starting moves the session to running and counts one more run.

```quint
pure def canStart(s: Session): bool = s.phase == Idle
pure def start(s: Session): Session =
  { ...s, phase: Running, started: s.started + 1 }
```

### A running session can ask for an approval

While it waits, the run is still live and nothing else can start.

```quint
pure def canRequestApproval(s: Session): bool = s.phase == Running
pure def requestApproval(s: Session): Session = { ...s, phase: AwaitingApproval }
```

### An approval resumes the same run

Approving and denying both settle the approval; only denying ends the run.

```quint
pure def canApprove(s: Session): bool = s.phase == AwaitingApproval
pure def approve(s: Session): Session = { ...s, phase: Running }

pure def canDeny(s: Session): bool = s.phase == AwaitingApproval
pure def deny(s: Session): Session =
  { ...s, phase: Failed, settled: s.settled + 1 }
```

### A running turn finishes or fails

Either end settles exactly the run that was live.

```quint
pure def canFinish(s: Session): bool = s.phase == Running
pure def finish(s: Session): Session =
  { ...s, phase: Completed, settled: s.settled + 1 }

pure def canFailRun(s: Session): bool = s.phase == Running
pure def failRun(s: Session): Session =
  { ...s, phase: Failed, settled: s.settled + 1 }
```

### Cancellation ends a live run

A session without a live run stays idle; it has nothing to cancel.

```quint
pure def canCancel(s: Session): bool = isLive(s.phase)
pure def cancel(s: Session): Session =
  { ...s, phase: Cancelled, settled: s.settled + 1 }
```

## Rules

### Settled runs never exceed started runs

```quint
pure def alwaysSettledWithinStarted(s: Session): bool =
  0 <= s.settled and s.settled <= s.started
```

### A live session has exactly one open run

```quint
pure def alwaysLiveHasOneOpenRun(s: Session): bool =
  isLive(s.phase) implies s.started == s.settled + 1
```

### A session that is not live has no open run

```quint
pure def alwaysQuietIsSettled(s: Session): bool =
  not (isLive(s.phase)) implies s.started == s.settled
```

### A cancelled session never leaves cancelled

No event is allowed to leave the cancelled phase, so every step keeps it.

```quint
pure def stepCancelledIsTerminal(before: Session, after: Session): bool =
  before.phase == Cancelled implies after.phase == Cancelled
```

### Started runs never decrease

```quint
pure def stepStartedNeverDecreases(before: Session, after: Session): bool =
  before.started <= after.started
```

## Reachability

### A session can be running, waiting, completed, failed and cancelled

```quint
pure def sometimesRunning(s: Session): bool = s.phase == Running
pure def sometimesAwaitingApproval(s: Session): bool = s.phase == AwaitingApproval
pure def sometimesCompleted(s: Session): bool = s.phase == Completed
pure def sometimesFailed(s: Session): bool = s.phase == Failed
pure def sometimesCancelled(s: Session): bool = s.phase == Cancelled
```
