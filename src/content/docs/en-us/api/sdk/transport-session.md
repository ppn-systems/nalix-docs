---
title: Transport Session
description: Reference for ITransportSession, TransportSession, and SessionState in Nalix.SDK.Transport — client session contract, ephemeral cryptographic state, auto-reconnect, and keepalive monitoring.
section: API Reference
package: Nalix.SDK
---

**Namespace:** `Nalix.SDK.Transport`  
**Assembly:** `Nalix.SDK`

`ITransportSession` and its abstract base implementation `TransportSession` (`public abstract class TransportSession : IDisposable, IAsyncDisposable, ITransportSession`) define the unified client session contract across [TcpSession](./tcp-session.md), [DatagramSession](./datagram-session.md), and [WebSocketSession](./websocket-session.md). Ephemeral security and connection state (`Secret`, `SessionToken`, `EncryptionEnabled`, `LocalPort`) is stored in `SessionState`, allowing a `DatagramSession` to derive its keys from the `Secret` of the stream session it is bound to.

## Source Mapping

- `src/Nalix.SDK/Transport/ITransportSession.cs`
- `src/Nalix.SDK/Transport/TransportSession.cs`
- `src/Nalix.SDK/Transport/SessionState.cs`
- `src/Nalix.SDK/Transport/Internal/ReconnectSupervisor.cs`

## Class Hierarchy

```mermaid
classDiagram
    class ITransportSession {
        <<interface>>
        +Options: TransportOptions
        +State: SessionState
        +IsConnected: bool
        +OnReauthenticateAsync: Func~CancellationToken, Task~?
        +OnResumedAsync: Func~CancellationToken, Task~?
        +ConnectAsync(host, port, ct) Task
        +DisconnectAsync() Task
        +SendAsync(packet, ct) Task
        +SendAsync(packet, encrypt, ct) Task
        +SendAsync(payload, encrypt, ct) Task
        +ResetSequenceCounters() void
        +WaitUntilReadyAsync(ct) Task
    }
    class TransportSession {
        <<abstract>>
        +OnConnected: event EventHandler?
        +OnReady: event EventHandler?
        +OnDisconnected: event EventHandler~Exception~?
        +OnMessageReceived: event EventHandler~IBufferLease~?
        +OnError: event EventHandler~Exception~?
    }
    class SessionState {
        +Secret: Bytes32
        +SessionToken: ulong
        +EncryptionEnabled: bool
        +LocalPort: int
        +Reset() void
    }
    ITransportSession <|.. TransportSession
    TransportSession --> SessionState : State
    TransportSession <|-- TcpSession
    TransportSession <|-- DatagramSession
    TransportSession <|-- WebSocketSession
```

## `SessionState` Reference

```csharp
namespace Nalix.SDK.Transport;

public class SessionState
{
    public Bytes32 Secret { get; set; }
    public ulong SessionToken { get; set; }
    public bool EncryptionEnabled { get; set; }
    public int LocalPort { get; set; }

    public SessionState();
    public void Reset();
}
```

| Property | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `Secret` | `Bytes32` | `Bytes32.Zero` | 32-byte symmetric encryption key derived during `HandshakeAsync` or rotated via `RekeyAsync`. |
| `SessionToken` | `ulong` | `0` | 8-byte Snowflake session token assigned by the server in `SessionEstablished` / `SessionResume` (used for 0-RTT resume). |
| `EncryptionEnabled` | `bool` | `false` | `true` once `HandshakeAsync` or `ResumeSessionAsync` completes; controls whether outbound packets are encrypted by default. |
| `LocalPort` | `int` | `0` | Local TCP socket port recorded by `TcpSession.ConnectAsync` and `ConnectWithProxyAsync`; cleared by `Reset()`. |

:::tip[Datagram sessions]
A `DatagramSession` is constructed from an established `TransportSession` (`new DatagramSession(stream)`) and shares that session's `State`, so it derives its datagram keys from `State.Secret`. See [DatagramSession](./datagram-session.md).
:::

## `ITransportSession` & `TransportSession` Members

### Properties

| Property | Type | Description |
| :--- | :--- | :--- |
| `Options` | `TransportOptions` | Persistent client configuration ([TransportOptions](../options/sdk/transport-options.md)). |
| `State` | `SessionState` | Ephemeral session state (`Secret`, `SessionToken`, `EncryptionEnabled`, `LocalPort`). |
| `IsConnected` | `bool` | `true` when the underlying socket is open and the session is not disposed. |
| `OnReauthenticateAsync` | `Func<CancellationToken, Task>?` | Optional callback invoked by `ReconnectSupervisor` after an automatic reconnect performs a fresh handshake (before `OnReady` is signaled). |
| `OnResumedAsync` | `Func<CancellationToken, Task>?` | Optional callback invoked by `ReconnectSupervisor` after an automatic reconnect successfully resumes an existing session (before `OnReady` is signaled). |

### Events

| Event | Type | Description |
| :--- | :--- | :--- |
| `OnConnected` | `EventHandler?` | Raised when the physical transport socket connects. |
| `OnReady` | `EventHandler?` | Raised after `HandshakeAsync` or `ResumeSessionAsync` completes (and after `OnReauthenticateAsync` / `OnResumedAsync` on auto-reconnect). |
| `OnDisconnected` | `EventHandler<Exception>?` | Raised when the connection closes or drops. |
| `OnMessageReceived` | `EventHandler<IBufferLease>?` | Raised synchronously for each decrypted/decompressed inbound frame. The transport owns the `IBufferLease` and disposes it when the event returns (call `lease.Retain()` if retaining beyond the callback). |
| `OnError` | `EventHandler<Exception>?` | Raised when a transport, framing, or cryptographic error occurs. |

### Methods

| Method | Signature | Description |
| :--- | :--- | :--- |
| `ConnectAsync` | `Task ConnectAsync(string? host = null, ushort? port = null, CancellationToken ct = default)` | Connects to `host`/`port` (defaulting to `Options.Address` and `Options.Port`) and automatically calls `PacketRegistry.Build()` if not yet built. |
| `DisconnectAsync` | `Task DisconnectAsync()` | Marks the disconnect as intentional (suppressing auto-reconnect) and closes the underlying transport. |
| `SendAsync(IPacket, ...)` | `Task SendAsync(IPacket packet, CancellationToken ct = default)` | Auto-stamps `packet.Header.SequenceId` if `0`, serializes `packet`, and transmits it using `State.EncryptionEnabled`. |
| `SendAsync(IPacket, bool?, ...)` | `Task SendAsync(IPacket packet, bool? encrypt = null, CancellationToken ct = default)` | Serializes and transmits `packet` with an explicit encryption override. |
| `SendAsync(ReadOnlyMemory<byte>, ...)` | `Task SendAsync(ReadOnlyMemory<byte> payload, bool? encrypt = null, CancellationToken ct = default)` | Transmits raw pre-serialized bytes with an optional encryption override. |
| `ResetSequenceCounters` | `void ResetSequenceCounters()` | Resets outbound and inbound `SequenceCounter` state (called automatically by `HandshakeAsync` and `RekeyAsync` when the new key is installed; connecting or resuming keeps the counters). |
| `WaitUntilReadyAsync` | `Task WaitUntilReadyAsync(CancellationToken ct = default)` | Awaits any in-flight `ReconnectSupervisor` recovery (including handshake/resume and `OnReauthenticateAsync` / `OnResumedAsync`). Completes immediately if already connected. |
| `NextSequenceId` | `ushort NextSequenceId()` | Reserves the next outbound `SequenceId` from the session counter; `0` ("unset") is skipped when the counter wraps. |
| `StampSequenceId` | `ushort StampSequenceId(IPacket packet)` | Sets `packet.Header.SequenceId` from `NextSequenceId()` when it is `0` and returns the value the packet carries; a packet that already has a non-zero `SequenceId` is left untouched. Concrete sessions call it from `SendAsync(IPacket, ...)` before serialization. |
| `Dispose` | `void Dispose()` | Marks the disconnect as intentional, stops keepalive monitoring, closes the transport, and releases locks. Starts the disconnect and returns. |
| `DisposeAsync` | `ValueTask DisposeAsync()` | Disconnects gracefully, waits until the transport and its receive loop have shut down, then releases all resources. Safe to call more than once and together with `Dispose()`; the disconnect is application-initiated, so it never starts an auto-reconnect. A failing disconnect does not prevent the resources from being released. |
| `DisposeAsyncCore` | `protected virtual ValueTask DisposeAsyncCore()` | The asynchronous part of `DisposeAsync`; defaults to `DisconnectAsync()`. `TcpSession` and `WebSocketSession` override it to also wait for the receive loop. |

## Built-In Resilience Mechanics

### 1. Automatic Reconnect (`ReconnectSupervisor`)
When `Options.AutoReconnectEnabled = true` and an unexpected disconnect occurs (`DisconnectAsync()` was not called by the application):
1. `ReconnectSupervisor` backs off exponentially from `Options.ReconnectBaseDelayMillis` (`500` ms) up to `Options.ReconnectMaxDelayMillis` (`30,000` ms), retrying up to `Options.ReconnectMaxAttempts` (`0` = unlimited).
2. Calls `ConnectWithResumeDetailedAsync` to attempt a 0-RTT session resume first, falling back to `HandshakeAsync` when needed. It dials the endpoint the session last connected to, including a host and port passed to `ConnectAsync`.
3. Invokes `OnResumedAsync` (if resumed) or `OnReauthenticateAsync` (if fresh handshake) before unblocking `WaitUntilReadyAsync` and firing `OnReady`.

### 2. Keepalive Probing
When `Options.KeepAliveIntervalMillis > 0`, `TransportSession` runs a background loop that calls `PingAsync(Options.KeepAliveTimeoutMillis)` every `KeepAliveIntervalMillis` (skipping while a handshake/resume negotiation is active). If `Options.KeepAliveMissThreshold` (`3`) consecutive pings fail, `FaultFromKeepAliveAsync` tears down the dead socket as an unexpected fault so `ReconnectSupervisor` can recover it.

## Related APIs

- [TCP Session](./tcp-session.md)
- [Datagram Session](./datagram-session.md)
- [WebSocket Session](./websocket-session.md)
- [Session Extensions](./tcp-session-extensions.md)
- [Transport Options](../options/sdk/transport-options.md)
