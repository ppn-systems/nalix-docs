---
title: Resume Extensions
description: Reference for ResumeExtensions in Nalix.SDK.Transport.Extensions — 0-RTT session resumption (ResumeSessionAsync, ConnectWithResumeAsync, ConnectWithResumeDetailedAsync) with HmacKeccak256 proof-of-possession.
section: API Reference
package: Nalix.SDK
---

**Namespace:** `Nalix.SDK.Transport.Extensions`  
**Assembly:** `Nalix.SDK`

`ResumeExtensions` enables **0-RTT cryptographic session resumption** over any `ITransportSession` when reconnecting to a server within [SessionStoreOptions.SessionTtl](../options/network/session-store-options.md) (default `5` minutes). If the server's session snapshot has expired or been evicted, `ConnectWithResumeAsync` and `ConnectWithResumeDetailedAsync` automatically fall back to a full [HandshakeAsync](./handshake-extensions.md).

## Source Mapping

- `src/Nalix.SDK/Transport/Extensions/ResumeExtensions.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionResume.cs`
- `src/Nalix.Codec/Security/Hashing/HmacKeccak256.cs`

## Public API Reference

```csharp
namespace Nalix.SDK.Transport.Extensions;

public static class ResumeExtensions
{
    public static ValueTask<ProtocolReason> ResumeSessionAsync(
        this ITransportSession session,
        CancellationToken ct = default);

    public static ValueTask<bool> ConnectWithResumeAsync(
        this ITransportSession session,
        string? host = null,
        ushort? port = null,
        CancellationToken ct = default);

    public static ValueTask<ProtocolReason> ConnectWithResumeDetailedAsync(
        this ITransportSession session,
        string? host = null,
        ushort? port = null,
        CancellationToken ct = default);
}
```

## 0-RTT Resumption & Proof-of-Possession Flow

```mermaid
sequenceDiagram
    participant C as Client (ITransportSession)
    participant S as Server (SessionHandlers + ISessionService)

    Note over C: Requires State.SessionToken != 0 && !State.Secret.IsZero
    Note over C: proofData = [SessionToken (8B LE) || (UnixSecondsNow / 30) (8B LE)]<br/>clientProof = HmacKeccak256.Compute(State.Secret, proofData)
    C->>S: SessionResume (OpCode = 2, Stage = REQUEST, SessionToken, Proof = clientProof [32B])

    alt Session Valid (Response.Reason == ProtocolReason.NONE)
        S-->>C: SessionResume (Stage = RESPONSE, Reason = NONE, NewSessionToken, ServerProof [32B]) encrypted with State.Secret
        Note over C: Verify ServerProof == HmacKeccak256.Compute(State.Secret, ["nalix.resume.response" || NewSessionToken || timeWindow])<br/>State.SessionToken = NewSessionToken<br/>State.EncryptionEnabled = true<br/>NotifyReady() -> Return ProtocolReason.NONE
    else Session Expired / Unknown / Invalid Proof
        S-->>C: SessionResume (Stage = RESPONSE, Reason = SESSION_EXPIRED / ...)
        Note over C: Return response.Reason (State is left untouched, ConnectWithResumeAsync reconnects and falls back to HandshakeAsync)
    end
```

### Cryptographic Proof-of-Possession (`HmacKeccak256`)

1. **Client Proof**: `ResumeSessionAsync` constructs a 16-byte buffer containing `SessionToken` (`ulong`, little-endian at `0..8`) and the 30-second time bucket `Clock.UnixSecondsNow() / 30` (`long`, little-endian at `8..16`), and computes a 32-byte `HmacKeccak256.Compute(session.State.Secret.AsSpan(), proofData)` without exposing `Secret` on the wire.
2. **Mutual Server Proof Verification**: When the server accepts the resume request (`response.Reason == ProtocolReason.NONE`), it rotates the token to a new `SessionToken` and signs `["nalix.resume.response" || NewSessionToken (8B LE) || (UnixSecondsNow / 30) (8B LE)]` with the same `Secret`. The label keeps the response proof apart from a request proof, so a reflected request is not a valid response. The success response is encrypted with the session key; a decline is sent in plaintext. The client accepts `response.Proof` for the previous, current or next 30-second bucket and verifies it before enabling encryption.
3. **Sequence Continuation**: A resume does not reset the client's sequence counters (a full handshake does). The server restores its send/receive sequence state from the stored snapshot instead of restarting at `0`, so both windows continue where the previous connection stopped. When the original connection is still open on the server, its newer live counters are used and that connection is closed.
4. **Failure mapping**: `ResumeSessionAsync` returns `SESSION_NOT_FOUND` when `State.SessionToken` is `0` or `State.Secret` is zero, the server's `Reason` when it declines, and `CANCELLED`, `TIMEOUT`, `NETWORK_ERROR` or `STATE_VIOLATION` when the exchange is cancelled, times out, hits a `NetworkException` or an `InvalidOperationException`. Declines, failures and fallbacks are reported through `DiagnosticsEvents.Resumption.*`.

## Method Comparison

| Method | Return Type | Behavior |
| :--- | :--- | :--- |
| `ResumeSessionAsync` | `ValueTask<ProtocolReason>` | Assumes socket is already connected (`session.IsConnected == true`). Returns `ProtocolReason.NONE` if the session was resumed, or the failure `ProtocolReason` (`SESSION_EXPIRED`, `SERVICE_UNAVAILABLE`, `TIMEOUT`, etc.). |
| `ConnectWithResumeAsync` | `ValueTask<bool>` | Calls `ConnectAsync`, attempts `ResumeSessionAsync` (returning `true` when `ProtocolReason.NONE`), and when it fails reconnects the socket and falls back to `HandshakeAsync` (returning `false`) if `Options.ResumeFallbackToHandshake` is `true`; otherwise throws `NetworkException("Session resume failed: ...")`. Cancelling `ct` throws `OperationCanceledException` instead of falling back. When `Options.ResumeEnabled` is `false` no resume is attempted (reason `LOCAL_POLICY`) and the handshake runs directly. |
| `ConnectWithResumeDetailedAsync` | `ValueTask<ProtocolReason>` | Identical to `ConnectWithResumeAsync`, returning `ProtocolReason.NONE` when the existing session was resumed or the underlying `ProtocolReason` why resumption failed before `HandshakeAsync` fallback. Used internally by `ReconnectSupervisor`. |

## Usage Example

```csharp
using System;
using Nalix.SDK.Options;
using Nalix.SDK.Transport;
using Nalix.SDK.Transport.Extensions;

using TcpSession client = new(new TransportOptions
{
    Address = "127.0.0.1",
    Port = 57206
});

// Connect and automatically resume if State.SessionToken is populated,
// or perform a fresh X25519 handshake on first connect:
bool wasResumed = await client.ConnectWithResumeAsync();
Console.WriteLine(wasResumed ? "Resumed existing session (0-RTT)." : "Established new session.");
```

## Related APIs

- [Handshake Extensions](./handshake-extensions.md)
- [Transport Session](./transport-session.md)
- [Session Resume (Server)](../security/session-resume.md)
- [Session Store Options](../options/network/session-store-options.md)
