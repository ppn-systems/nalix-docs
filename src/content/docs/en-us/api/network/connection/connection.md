---
title: Connection
description: Reference for Nalix.Network.Connections.Connection — server-side IConnection implementation owning socket transports, session identity, cryptographic secrets, attributes, and event bridges.
section: API Reference
package: Nalix.Network
---

**Namespace:** `Nalix.Network.Connections`  
**Assembly:** `Nalix.Network`

`Connection` (`public sealed partial class Connection : IConnection, IConnectionErrorTracked, IConnectionTrafficMetrics, IConnectionPendingPackets, IPooledConnectContextPool, IPooledEventArgsOwner, TimingWheel.ITimeoutTrackedConnection, ICloseSignaledConnection`) is the server-side representation of a connected client session. It owns the underlying `SocketConnection`, acts as its own TCP transport (`IConnection.ITransport`, `IConnection.ISocketTransport`), and holds cryptographic state (`Secret`, `Algorithm`, `Level`), pooled `Attributes`, and dual-lane `AsyncCallback` event bridges.

## Source Mapping

- `src/Nalix.Abstractions/Networking/IConnection.cs`
- `src/Nalix.Abstractions/Networking/IConnection.Transmission.cs`
- `src/Nalix.Abstractions/Networking/IConnection.ErrorTracked.cs`
- `src/Nalix.Abstractions/Networking/IConnection.TrafficMetrics.cs`
- `src/Nalix.Abstractions/Networking/IConnection.PendingPackets.cs`
- `src/Nalix.Network/Connections/Connection.cs`
- `src/Nalix.Network/Internal/Connections/ConnectionBacking.cs`

## Architectural Pipeline

```mermaid
flowchart TD
    subgraph Transport["Transport Layer (SocketConnection)"]
        RawData["Inbound Framed Lease (OnFrameReceived)"]
        FrameSent["Outbound Frame Sent (OnFrameSent)"]
        RawClose["Socket Disconnect / Dispose"]
    end

    subgraph Bridge["Connection Internal Bridges"]
        ProcessBridge["MessageProcessingBridge (CallbackLane.Process / Inline)"]
        PostBridge["MessageProcessedBridge (CallbackLane.Post)"]
        CloseBridge["ConnectionClosedBridge (High-Priority Lane)"]
    end

    subgraph App["IConnection Events"]
        OnProcess["MessageProcessing"]
        OnPost["MessageProcessed"]
        OnClose["ConnectionClosed"]
    end

    RawData -->|"AsyncCallback.Invoke / InvokeInline"| ProcessBridge
    ProcessBridge --> OnProcess
    FrameSent -->|"AsyncCallback.Invoke(..., CallbackLane.Post)"| PostBridge
    PostBridge --> OnPost

    RawClose -->|"AsyncCallback.InvokeHighPriority"| CloseBridge
    CloseBridge --> OnClose
```

## Public Constructors

| Constructor | Signature | Description |
| :--- | :--- | :--- |
| Standard | `public Connection(Socket socket, IOpCodeExtractor packetClassifier)` | Creates a connection using `socket.RemoteEndPoint` as `NetworkEndpoint` and assigns a new `SnowflakeType.Session` `ConnectionId`. |
| Proxy Protocol | `public Connection(Socket socket, IOpCodeExtractor packetClassifier, EndPoint realEndPoint)` | Creates a connection overriding `NetworkEndpoint` with `realEndPoint` extracted from a PROXY v1/v2 header. |

## Public Properties & Events

| Member | Type | Description |
| :--- | :--- | :--- |
| `ConnectionId` | `ulong` | Unique 64-bit session identifier (`Snowflake.NewId(SnowflakeType.Session).ToUInt64()`). |
| `UserId` | `string?` | Optional application user identifier (populated by `ConnectionUserExtensions.MapToUserAsync`). |
| `NetworkEndpoint` | `INetworkEndpoint` | Remote client endpoint (`SocketEndpoint` snapshot; preserves real client IP when behind PROXY Protocol). |
| `PacketClassifier` | `IOpCodeExtractor` | Opcode extractor bound by the listener's `IProtocol`. |
| `Transport` | `IConnection.ITransport` | The connection's transport: the `Connection` itself (`Connection.Transport.cs`). Throws `ObjectDisposedException` if disposed. Replaces the former `TCP` / `UDP` / `IsUdpCreated` members; a datagram session is a separate `DatagramConnection`. |
| `Attributes` | `IObjectMap<AttributeKey, object>` | Lazily rented, pooled attribute map (`ObjectMap<AttributeKey, object>`) for per-connection state. |
| `RateLimitCache` | `ConcurrentDictionary<ushort, object>` | Per-connection `ScopedEndpoint` cache used by `PolicyRateLimiter`. |
| `Level` | `PermissionLevel` | Current authorization level (defaults to `PermissionLevel.NONE`). |
| `Algorithm` | `CipherSuiteType` | Negotiated symmetric cipher suite (defaults to `CipherSuiteType.Chacha20Poly1305`). |
| `Secret` | `Bytes32` | 32-byte session key derived during the X25519 handshake (zeroed on disposal). |
| `UpTime` | `long` | Elapsed connection lifetime in milliseconds. |
| `LastPingTime` | `long` | Monotonic Unix timestamp (ms) of the last received data; each chunk of a fragmented message counts. |
| `IdleTimeoutMs` | `int` | Per-connection idle timeout threshold in milliseconds (defaults to `TimingWheelOptions.IdleTimeoutMs`). |
| `ExcludeFromIdleTimeout` | `bool` | When `true`, exempts this connection from `TimingWheel` idle reaping. |
| `PendingPackets` | `int` | Number of packets currently pending in `CallbackLane.Process` (`IConnectionPendingPackets`). |
| `ErrorCount` | `int` | Protocol/transport errors recorded via `IncrementErrorCount()` in the current `ConnectionGuardOptions.ErrorWindow`. |
| `BytesSent` / `BytesReceived` | `long` | Raw wire bytes: the TCP `SocketConnection` counters plus bytes added through `IncrementBytesSent` / `IncrementBytesReceived`. |
| `PacketsDropped` | `long` | Total packets dropped for this connection due to backpressure or validation failures. |
| `IsDisposed` | `bool` | `true` once the connection backing has been disposed and returned to the pool. |
| `MessageProcessing` | `event EventHandler<IConnectionEventArgs>` | Raised via `OnFrameReceived` (`CallbackLane.Process` or `InvokeInline`) when an inbound frame arrives. |
| `MessageProcessed` | `event EventHandler<IConnectionEventArgs>` | Raised via `OnFrameSent` on `CallbackLane.Post` when `SocketConnection` finishes sending an outbound frame. Runs inline when the single subscriber is a `Protocol` with `SupportsInlinePostProcessing == true`. |
| `ConnectionClosed` | `event EventHandler<IConnectionEventArgs>` | Raised once during connection teardown before `Attributes` are returned to the pool. |

## Public Methods

| Method | Signature | Behavior |
| :--- | :--- | :--- |
| `Disconnect` | `public void Disconnect(string? reason = null)` | Logs the optional disconnect reason and initiates idempotent connection disposal (`Dispose()`). |
| `UpdateIdleTimeout` | `public void UpdateIdleTimeout(int newTimeoutMs)` | Updates `IdleTimeoutMs` (`> 0`, otherwise throws `ArgumentOutOfRangeException`) and reschedules the connection if `TimingWheel` is tracking it. |
| `ResetIdleTimeout` | `void IConnection.ResetIdleTimeout()` | Explicit interface implementation: restores the configured `TimingWheelOptions.IdleTimeoutMs`, for example after a proof-of-work handshake shortened the timeout. |
| `IncrementErrorCount` | `public void IncrementErrorCount()` | Atomically increments `ErrorCount`; automatically calls `Disconnect("Exceeded maximum error threshold.")` when `ErrorCount >= ConnectionGuardOptions.MaxErrorThreshold` (`50`). |
| `IncrementBytesSent` / `IncrementBytesReceived` | `public void IncrementBytesSent(int bytes)` / `IncrementBytesReceived(int bytes)` | Atomically adds to connection traffic counters. |
| `IncrementPacketsDropped` | `public void IncrementPacketsDropped()` | Atomically increments `PacketsDropped`. |
| `Dispose` | `public void Dispose()` | Fires `ConnectionClosed` while `Attributes` are still readable, zeroes `Secret`, returns `backing.Attributes?.Return()` to its pool, breaks the `TimingWheel.TimeoutTask` reference for instant GC, disposes sockets, and returns `ConnectionBacking` to `ObjectPoolManager.Shared`. |

### `IConnectionPendingPackets`

`IConnectionPendingPackets` (`Nalix.Abstractions.Networking`) is a public interface with one member, `int PendingPackets { get; }`: the number of received packets whose processing callback has not completed yet. `Connection`, `WebSocketConnection` and `DatagramConnection` implement it. During a graceful shutdown, the host waits, up to `HostingOptions.GracefulDrainTimeoutMs`, for every connection in the hub to report `0`.

A custom `IConnection` type that queues received packets should implement it; a connection that does not is treated as having nothing pending. Implementations must allow reads from any thread, also after the connection was disposed.

## Related APIs

- [Socket Connection](../socket-connection.md)
- [Datagram Listener](../datagram-listener.md) (`DatagramConnection`)
- [WebSocket Connection](../websocket-connection.md)
- [Connection Hub](./connection-hub.md)
- [Connection Events](./connection-events.md)
- [Connection Extensions](./connection-extensions.md)
