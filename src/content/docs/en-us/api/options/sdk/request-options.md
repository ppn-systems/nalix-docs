---
title: Request Options & RequestOutcome
description: Reference for RequestOptions, RequestOutcome<T>, RequestOutcomeKind, and RequestRejectedException in Nalix.SDK.Options — per-request timeout, retry, encryption overrides, server rejections, and non-throwing outcomes.
section: API Reference
package: Nalix.SDK
---

**Namespace:** `Nalix.SDK.Options`  
**Assembly:** `Nalix.SDK`

`RequestOptions` (`public sealed record RequestOptions`) configures per-call timeout, retry, overall deadline, retry delay, server-rejection handling, and frame encryption behavior for `RequestAsync<TResponse>`, `TryRequestAsync<TResponse>`, `StreamAsync`, `RequestWithStreamAsync`, and `CreateRpcClient<T>`. `RequestOutcome<T>` (`public readonly struct RequestOutcome<T>`) and `RequestOutcomeKind` represent the non-throwing result returned by `TryRequestAsync<TResponse>`. `RequestRejectedException` reports a request the server answered with a `FAIL` directive.

## Source Mapping

- `src/Nalix.SDK/Options/RequestOptions.cs`
- `src/Nalix.SDK/Options/RequestOutcome.cs`
- `src/Nalix.SDK/Options/RequestRejectedException.cs`
- `src/Nalix.SDK/Transport/Extensions/RequestExtensions.cs`
- `src/Nalix.SDK/Options/TransportOptions.cs`

## 1. `RequestOptions` Reference

```csharp
namespace Nalix.SDK.Options;

public sealed record RequestOptions
{
    public const int DefaultTimeoutMs = 5_000;
    public static RequestOptions Default { get; } = new();

    public int TimeoutMs { get; init; } = DefaultTimeoutMs;
    public int RetryCount { get; init; }
    public int DeadlineMs { get; init; }
    public int RetryDelayMs { get; init; }
    public bool? Encrypt { get; init; }
    public bool FailOnDirective { get; init; }
    public bool RetryOnRejection { get; init; }
    public int MaxRetryAfterMs { get; init; } = 30_000;

    public void Validate();

    public RequestOptions WithTimeout(int ms);
    public RequestOptions WithRetry(int count);
    public RequestOptions WithDeadline(int ms);
    public RequestOptions WithRetryDelay(int ms);
    public RequestOptions WithFailOnDirective(bool enabled = true);
    public RequestOptions WithRetryOnRejection(bool enabled = true);
    public RequestOptions WithEncrypt(bool? encrypt = true);
}
```

### Properties & Defaults

| Property | Type | Default | Validation | Runtime Effect |
| :--- | :--- | ---: | :--- | :--- |
| `TimeoutMs` | `int` | `5_000` (`5s`) | `>= 0` (`ArgumentOutOfRangeException`) | Milliseconds each attempt may take, covering the send and the wait for the response (`0` waits indefinitely). |
| `RetryCount` | `int` | `0` | `>= 0` (`ArgumentOutOfRangeException`) | Number of additional attempts after a `TimeoutException`, or after a retryable rejection when `RetryOnRejection` is set (`0` = single attempt; total budget is at most `TimeoutMs * (RetryCount + 1)` plus the retry delays). |
| `DeadlineMs` | `int` | `0` (none) | `>= 0` (`ArgumentOutOfRangeException`) | Overall budget in milliseconds for the whole call: waiting for a reconnect, every attempt and every retry delay. Each attempt waits at most `min(TimeoutMs, time left)`; no attempt starts once the budget is spent. |
| `RetryDelayMs` | `int` | `0` (immediate) | `>= 0` (`ArgumentOutOfRangeException`) | Base delay in milliseconds before a retry. Doubles on each further retry with ±20% jitter and never runs past `DeadlineMs`. |
| `Encrypt` | `bool?` | `null` | — | `true` always encrypts (requires a completed handshake); `false` never encrypts (for example when the transport is wrapped in TLS); `null` follows `TransportOptions.EncryptRequestsByDefault` (when that is `true` the request follows the session's encryption state, otherwise it is not encrypted). Applies to any `ITransportSession` (`TcpSession`, `DatagramSession`, or `WebSocketSession`); a `DatagramSession` ignores it because every datagram is already sealed. |
| `FailOnDirective` | `bool` | `false` | — | `true` fails the call at once with `RequestRejectedException` when the server sends a `FAIL` directive for this request (matched by `SequenceId`, and by opcode when the directive states it). `false` ignores the directive, so the attempt waits out `TimeoutMs`. |
| `RetryOnRejection` | `bool` | `false` | — | `true` also enables the `FailOnDirective` behavior. A rejection that advises `RETRY` consumes one of the `RetryCount` retries: the call waits for the server's retry-after (at least the `RetryDelayMs` backoff, at most `MaxRetryAfterMs`, never past `DeadlineMs`) and resends. Any other rejection propagates immediately. |
| `MaxRetryAfterMs` | `int` | `30_000` (`30s`) | `>= 0` (`ArgumentOutOfRangeException`) | Upper bound in milliseconds on how long a server-supplied retry-after is honored. Set it with an object initializer or a `with` expression. |

:::warning[Idempotency & Retries]
Configuring `RetryCount > 0` is safe only for **idempotent** requests (annotated with `[PacketIdempotent]`). A client-side timeout does not prove the server did not receive or execute the previous attempt. The same applies to `RetryOnRejection`: a `FAIL` directive can also report an exception thrown by the handler.
:::

:::note[Retry semantics]
Only a `TimeoutException`, or a rejection advising `RETRY` when `RetryOnRejection` is set, triggers a retry; a dropped connection or send failure propagates immediately. When the session is not connected but `AutoReconnectEnabled` is set (or a reconnect is running), the request first waits for the `ReconnectSupervisor` to be ready within the remaining attempt budget (otherwise it throws `NetworkException`).
:::

## 2. `RequestOutcome<T>` & `RequestOutcomeKind` Reference

```csharp
namespace Nalix.SDK.Options;

public enum RequestOutcomeKind
{
    Ok,
    NotConnected,
    TimedOut,
    Failed,
    Rejected
}

public readonly struct RequestOutcome<T>
{
    public RequestOutcomeKind Kind { get; }
    public T? Value { get; }
    public Exception? Error { get; }

    public static RequestOutcome<T> Ok(T value);
    public static RequestOutcome<T> Fail(RequestOutcomeKind kind, Exception error);
}
```

| `RequestOutcomeKind` | `Value` | `Error` | Trigger Condition in `TryRequestAsync<T>` |
| :--- | :--- | :--- | :--- |
| `Ok` | Response instance `T` | `null` | Correlated `TResponse` packet arrived and passed optional `predicate`. |
| `NotConnected` | `default` | `NetworkException` | Session was not connected before the first send, and no reconnect completed in time. |
| `TimedOut` | `default` | `TimeoutException` | All `RetryCount + 1` attempts timed out without a matching response, or `DeadlineMs` ran out. |
| `Failed` | `default` | `NetworkException` or another non-fatal exception | The connection dropped during the request, or sending or matching failed (for example a `CipherException`, an oversized frame, or a `predicate` that throws). |
| `Rejected` | `default` | `RequestRejectedException` | The server sent a `FAIL` directive for the request. Reported only when `FailOnDirective` or `RetryOnRejection` is set. |

## 3. `RequestRejectedException` Reference

`RequestAsync<TResponse>` throws `RequestRejectedException` when the server answers with a `FAIL` directive instead of a response, for example because the request was rate limited or the client lacks the permission. It is raised only when `FailOnDirective` or `RetryOnRejection` is set; `TryRequestAsync<TResponse>` returns it as the `Error` of a `Rejected` outcome. The streaming helpers (`StreamAsync`, `RequestWithStreamAsync`) do not act on `FAIL` directives.

```csharp
namespace Nalix.SDK.Options;

public sealed class RequestRejectedException : Exception
{
    public RequestRejectedException(
        ProtocolReason reason, ProtocolAdvice action, ushort opCode, ushort sequenceId,
        TimeSpan? retryAfter = null, ushort credit = 0);

    public ProtocolReason Reason { get; }
    public ProtocolAdvice Action { get; }
    public ushort OpCode { get; }
    public ushort SequenceId { get; }
    public TimeSpan? RetryAfter { get; }
    public ushort Credit { get; }
    public bool IsRetryable { get; }
}
```

| Property | Meaning |
| :--- | :--- |
| `Reason` | Why the server rejected the request (for example `RATE_LIMITED` or `UNAUTHORIZED`). |
| `Action` | What the server advises the client to do. |
| `OpCode` | Opcode of the rejected request; `0` when the server did not state it. |
| `SequenceId` | Sequence id of the rejected request. |
| `RetryAfter` | How long the server asks the client to wait, or `null` when it did not say. |
| `Credit` | Remaining credit reported by the rate-limit middleware; `0` when not reported. |
| `IsRetryable` | `true` when `Action` is `ProtocolAdvice.RETRY`. |

```csharp
using System;
using Nalix.SDK.Options;
using Nalix.SDK.Transport.Extensions;

try
{
    PingReplyPacket reply = await session.RequestAsync<PingReplyPacket>(
        new PingRequestPacket(),
        RequestOptions.Default.WithFailOnDirective());
}
catch (RequestRejectedException ex)
{
    Console.WriteLine($"Rejected: {ex.Reason}, retry after {ex.RetryAfter}");
}

// Idempotent requests only: wait for the retry-after of the server and resend
PingReplyPacket retried = await session.RequestAsync<PingReplyPacket>(
    new PingRequestPacket(),
    RequestOptions.Default.WithRetry(3).WithRetryDelay(200).WithRetryOnRejection());
```

## Usage Example

```csharp
using System;
using Nalix.SDK.Options;
using Nalix.SDK.Transport.Extensions;

RequestOptions options = RequestOptions.Default
    .WithTimeout(3_000)
    .WithRetry(2)
    .WithRetryDelay(200)
    .WithDeadline(10_000)
    .WithEncrypt();

RequestOutcome<PingReplyPacket> result = await session.TryRequestAsync<PingReplyPacket>(
    new PingRequestPacket(),
    options);

if (result.Kind == RequestOutcomeKind.Ok)
{
    Console.WriteLine($"Reply received: {result.Value}");
}
else
{
    Console.WriteLine($"Failed ({result.Kind}): {result.Error?.Message}");
}
```

## Related APIs

- [Session Extensions (RequestAsync, TryRequestAsync)](../../sdk/tcp-session-extensions.md)
- [Transport Options](./transport-options.md)
- [WebSocket Transport Options](./websocket-transport-options.md)
