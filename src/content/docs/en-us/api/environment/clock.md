---
title: Clock
description: This page covers the public time utilities in Nalix.Environment.
section: API Reference
package: Nalix.Environment
---

This page covers the public time utilities in `Nalix.Environment`.

## Source mapping

- `src/Nalix.Environment/Time/Clock.cs`
- `src/Nalix.Environment/Time/Clock.Unix.cs`

## What it is

`Clock` is the shared time utility for monotonic timing, UTC time access, and Unix time conversion.

## Basic usage

```csharp
DateTime now = Clock.NowUtc();
long mono = Clock.MonoTicksNow();
double ms = Clock.MonoTicksToMilliseconds(mono);
```

## Public members

### Properties

| Member | Type | Description |
|--------|------|-------------|
| `TicksPerSecond` | `long` | Frequency of the high-resolution timer in ticks per second |
| `EpochMilliseconds` | `long` | Custom epoch (Unix ms) for ID generation (2025-01-01 UTC) |
| `SynchronizationOffset` | `TimeSpan` | Current synchronization offset applied to `NowUtc()` |
| `SynchronizationOffsetMilliseconds` | `double` | The same offset in milliseconds |
| `TimeProvider` | `System.TimeProvider` | A `TimeProvider` backed by `NowUtc()` and `MonoTicksNow()` |

### Methods

| Method | Return type | Description |
|--------|-------------|-------------|
| `NowUtc()` | `DateTime` | Current UTC time reconstructed from monotonic stopwatch |
| `UnixMillisecondsNow()` | `long` | Current Unix timestamp in milliseconds |
| `UnixSecondsNow()` | `long` | Current Unix timestamp in seconds |
| `UnixSecondsNowUInt32()` | `uint` | Current Unix timestamp in seconds as uint32 (safe until ~2106) |
| `UnixMicrosecondsNow()` | `long` | Current Unix timestamp in microseconds |
| `UnixTicksNow()` | `long` | Current Unix timestamp in ticks |
| `UnixTime()` | `TimeSpan` | Current Unix time as TimeSpan |
| `EpochMillisecondsNow()` | `long` | Milliseconds since the custom 2025-01-01 epoch |
| `ClampUnixMilliseconds(long, long, long)` | `long` | Clamps a Unix millisecond timestamp `value` into `[min, max]` |
| `MonoTicksNow()` | `long` | Current monotonic tick count (for latency/RTT measurement) |
| `MonoTicksToMilliseconds(long)` | `double` | Converts a monotonic tick delta into milliseconds |
| `Synchronize(DateTime)` | `void` | Sets the offset so `NowUtc()` matches an authoritative UTC timestamp (non-UTC input is converted) |
| `ApplyOffset(TimeSpan)` | `void` | Sets an explicit synchronization offset |
| `NudgeOffset(TimeSpan)` | `void` | Adjusts the current offset incrementally by a delta |
| `ResetSynchronization()` | `void` | Clears the offset and restores the local baseline |

`Synchronize`, `ApplyOffset` and `NudgeOffset` throw `ArgumentOutOfRangeException` when the resulting UTC timestamp would fall outside the valid `DateTime` range (`NudgeOffset` also when the adjusted offset overflows `Int64` ticks).

## Example

```csharp
long ms = Clock.UnixMillisecondsNow();
long mono = Clock.MonoTicksNow();

// Measure elapsed time
long start = Clock.MonoTicksNow();
// ... work ...
double elapsedMs = Clock.MonoTicksToMilliseconds(Clock.MonoTicksNow() - start);

// Custom epoch IDs
long id = Clock.EpochMillisecondsNow();
```

## Related APIs

- [Timing Scope](./timing-scope.md)
- [Time Synchronizer](../network/time/time-synchronizer.md)
