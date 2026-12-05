# Database migrations

A database records how many migrations it applied and which migration is the
target. Applying walks forward one migration at a time and never moves back.
Nothing applies before a backup exists, and replaying an already applied
migration leaves the database unchanged.

## Domain

### A database has its applied count, a target and a backup flag

```quint
type Db = { applied: int, target: int, backedUp: bool }
```

### A fresh database has applied nothing

```quint
pure val initial: Db = { applied: 0, target: 0, backedUp: false }
```

## Story: Reach a migration target

> As an operator, I want to move a database to a chosen migration target, so
> that deploys apply the migrations they ship with.

### A target is chosen at or above the current one

Targets never move backwards, so a plan cannot ask for a downgrade.

```quint
pure def canPlan(d: Db, version: int): bool = version >= d.target
pure def plan(d: Db, version: int): Db = { ...d, target: version }
```

### A backup is taken once, before anything applies

```quint
pure def canBackup(d: Db): bool = not (d.backedUp)
pure def backup(d: Db): Db = { ...d, backedUp: true }
```

### One migration applies at a time, toward the target

Applying needs a backup and a migration still to run.

```quint
pure def canApply(d: Db): bool = d.backedUp and d.applied < d.target
pure def apply(d: Db): Db = { ...d, applied: d.applied + 1 }
```

### Replaying an applied migration changes nothing

The migration runner retries; a retry at or below the applied count is a no-op.

```quint
pure def canReplay(d: Db, version: int): bool = version <= d.applied
pure def replay(d: Db, version: int): Db = d
```

## Rules

### The applied count stays within the target and never goes negative

```quint
pure def alwaysAppliedWithinTarget(d: Db): bool =
  0 <= d.applied and d.applied <= d.target
```

### Nothing applies before a backup

```quint
pure def alwaysBackupBeforeApply(d: Db): bool =
  d.applied > 0 implies d.backedUp
```

### The applied count only moves forward

```quint
pure def stepAppliedNeverDecreases(before: Db, after: Db): bool =
  before.applied <= after.applied
```

### The target only moves forward

```quint
pure def stepTargetNeverDecreases(before: Db, after: Db): bool =
  before.target <= after.target
```

### Applying advances by exactly one migration

```quint
pure def stepApplyIsOneStep(before: Db, after: Db): bool =
  after.applied <= before.applied + 1
```

### A replay leaves the database unchanged

```quint
pure def stepReplayChangesNothing(before: Db, via: str, after: Db): bool =
  via == "replay" implies after == before
```

## Reachability

### A database can be backed up, partly migrated and caught up

```quint
pure def sometimesBackedUp(d: Db): bool = d.backedUp
pure def sometimesProgressed(d: Db): bool = d.applied > 0
pure def sometimesCaughtUp(d: Db): bool = d.applied == d.target and d.target > 0
```
