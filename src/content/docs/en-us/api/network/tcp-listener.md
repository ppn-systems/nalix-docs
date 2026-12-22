---
title: TCP Listener
description: Reference for Nalix.Network.Listeners.Tcp.TcpListenerBase — SAEA accept workers, PROXY Protocol v1/v2 parsing, ConnectionGuard admission, and bounded accept-processing channel.
section: API Reference
package: Nalix.Network
---

**Namespace:** `Nalix.Network.Listeners.Tcp`  
**Assembly:** `Nalix.Network`

`TcpListenerBase` (`public abstract partial class TcpListenerBase : IListener`) is the base TCP server listener in `Nalix.Network` (and the base class of `WebSocketListenerBase`). It manages socket binding, multi-worker `SocketAsyncEventArgs` accept loops, optional PROXY Protocol v1/v2 real-IP extraction, `ConnectionGuard` admission control, a bounded accept-processing channel, and `TimingWheel` registration.

## Source Mapping

- `src/Nalix.Abstractions/Networking/IListener.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.Core.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.PublicMethods.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.Handle.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.ProcessChannel.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.ProxyProtocol.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.SocketConfig.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.Synchronization.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.Metrics.cs`
- `src/Nalix.Network/Internal/Tcp/ConnectionProcessQueue.cs`
- `src/Nalix.Network/Internal/Protocol/ProxyHeaderReader.cs`
- `src/Nalix.Network/Options/NetworkSocketOptions.cs`
- `src/Nalix.Network/Options/ProxyProtocolOptions.cs`

## Accept & Initialization Pipeline

```mermaid
flowchart TD
    Sock["Listening Socket (Port)"] --> Acc["SAEA Accept Worker (MaxParallel)"]
    Acc --> Proxy{"ProxyProtocolOptions.Enabled?"}
    Proxy -->|No| Guard["ConnectionGuard.TryAccept(remoteEndPoint)"]
    Proxy -->|Yes| ProxyGate["RequireTrustedProxy Check + Async PROXY v1/v2 Header Read"]
    ProxyGate -->|Valid Header| GuardReal["ConnectionGuard.TryAccept(realEndPoint)"]
    ProxyGate -->|Timeout / Invalid| Close["Close Socket"]
    Guard -->|Rejected| Close
    Guard -->|Accepted| Init["Create Connection (Events + TimingWheel)"]
    GuardReal -->|Accepted| Init
    GuardReal -->|Rejected| Close
    Init --> Enq["Bounded ProcessChannel.Writer.TryWrite"]
    Enq -->|Channel Full| Release["Disconnect (Releases Limiter Slot)"]
    Enq -->|Queued| Drain["ProcessChannel Consumer Worker"]
    Drain --> Reg["IConnectionHub.RegisterConnection"]
    Reg --> Proto["IProtocol.OnAccept(connection, ct)"]
```

## Constructors & Public API

```csharp
namespace Nalix.Network.Listeners.Tcp;

public abstract partial class TcpListenerBase : IListener
{
    protected TcpListenerBase(ushort port, IProtocol protocol, IConnectionHub hub, IConnectionGuard guard);
    protected TcpListenerBase(IProtocol protocol, IConnectionHub hub, IConnectionGuard guard);

    public int ProcessChannelCount { get; }
    public LMetrics Metrics { get; }
    protected internal IConnectionGuard Limiter { get; }

    public virtual void Activate(CancellationToken cancellationToken = default);
    public virtual void Deactivate(CancellationToken cancellationToken = default);

    public virtual string GenerateReport();
    public virtual void WriteReportData(Utf8JsonWriter writer);
    public void Dispose();
    protected virtual void Dispose(bool disposing);

    // Accept pipeline members available to derived listeners
    protected void ProcessConnection(IConnection connection);
    protected void HandleConnectionClose(object? sender, IConnectionEventArgs args);
    protected internal static void SafeCloseSocket(Socket socket);
    protected Task AcceptConnectionsAsync(IWorkerContext ctx, CancellationToken cancellationToken);
    protected void DoAccept(IConnection connection);
    protected internal void DISPATCH_CONNECTION(IConnection connection);
    protected bool InitializeOptions(Socket socket);
    protected void HandleAccept(SocketAsyncEventArgs args);
    protected void OnSyncAcceptCompleted(object? sender, SocketAsyncEventArgs args);
    protected void AcceptNext(SocketAsyncEventArgs args, CancellationToken cancellationToken);
}
```

| Protected member | Source | Behavior |
| :--- | :--- | :--- |
| `ProcessConnection(IConnection)` | `TcpListener.Handle.cs` | Registers a fully initialized connection in the hub, then hands it to the protocol; an exception thrown by `IProtocol.OnAccept` is caught, logged and the connection is closed, so the listener loop continues. |
| `HandleConnectionClose(object?, IConnectionEventArgs)` | `TcpListener.Handle.cs` | `ConnectionClosed` handler; returns immediately when `args` or its `Connection` is `null`. |
| `SafeCloseSocket(Socket)` | `TcpListener.Handle.cs` | Closes a socket that may be in an indeterminate state; exceptions are logged at `Debug` and not rethrown. |
| `AcceptConnectionsAsync(IWorkerContext, CancellationToken)` | `TcpListener.Handle.cs` | The accept worker loop; forwards each accepted connection for processing. It pauses 10 ms when the process channel is full, but not after a limiter rejection. |
| `DoAccept(IConnection)` | `TcpListener.Handle.cs` | Registers the connection in the hub, then calls `IProtocol.OnAccept(connection, ct)`. A connection that `OnAccept` closes or throws on is unregistered again. |
| `DISPATCH_CONNECTION(IConnection)` | `TcpListener.ProcessChannel.cs` | `protected internal`. Writes an accepted connection into the bounded process channel with `TryWrite`. If the channel is not available the connection is disposed; if the channel is full the new connection is dropped, the queue-full rejection metric is recorded and the connection is disconnected. |
| `InitializeOptions(Socket)` | `TcpListener.SocketConfig.cs` | `protected`. Sets `Blocking = true` and `NoDelay` from `NetworkSocketOptions.NoDelay` on an accepted socket; returns `false` (instead of throwing) when the socket was already aborted, reset or disposed. Throws `ArgumentNullException` for a `null` socket. |
| `HandleAccept(SocketAsyncEventArgs)`, `OnSyncAcceptCompleted(...)`, `AcceptNext(...)` | `TcpListener.Synchronization.cs` | SAEA accept completion handling and the accept loop; `AcceptNext` pauses 50 ms after an unexpected exception before retrying. |

## Metrics (`TcpListenerBase.LMetrics`)

`TcpListenerBase.LMetrics` (`Nalix.Network.Listeners.Tcp`, `TcpListener.Metrics.cs`) is a public sealed nested class exposed through `TcpListenerBase.Metrics`. It tracks connection lifecycle counters using lock-free atomic reads. All members are read-only `long` properties:

| Property | Meaning |
| :--- | :--- |
| `TotalAccepted` | Connections accepted. |
| `TotalErrors` | Acceptance errors. |
| `TotalRejected` | Rejected connections, including queue-full and limiter rejections. |
| `TotalProxyProtocolErrors` | PROXY protocol handshake errors. |
| `TotalQueueFullRejections` | Rejections because the queue was full. |
| `TotalLimiterRejections` | Rejections by the connection limiter/guard. |

## Key Subsystems

### 1. Socket Binding & Tuning (`TcpListener.SocketConfig.cs`)

- **Dual-Stack IPv6 / IPv4 Fallback**: When `NetworkSocketOptions.EnableDualStack` is `true` (default), `TcpListenerBase` binds an `InterNetworkV6` socket with `DualMode = _config.DualMode` (`true`), falling back to `InterNetwork` (IPv4) if the OS does not support IPv6 dual-stack.
- **Socket Options**: Configures `ReuseAddress`, `ReusePort`, `TcpFastOpen`, `Backlog` (`512`), `NoDelay` (`true`), `SendBufferSize`/`ReceiveBufferSize` (`BufferSize = 65536`), and cross-platform TCP Keep-Alive probes (`120` time, `30` interval, `5` retries). `SO_REUSEPORT` is only applied on Linux.

### 2. PROXY Protocol v1/v2 (`TcpListener.ProxyProtocol.cs`)

When `ProxyProtocolOptions.Enabled` is `true`:

- `ProxyProtocolOptions.RequireTrustedProxy` must also be `true` (the constructor validates the options and throws `ArgumentException` otherwise), so only physical peers matching `TrustedProxyOptions` are permitted to send a PROXY header.
- Bounds concurrent in-flight PROXY header reads to `ProxyProtocolOptions.MaxPendingProxyConnections` (`1024`) with a timeout of `HeaderTimeoutMs` (`2000` ms). A complete but invalid header closes the socket at once.
- Parses PROXY v1 or v2 headers via `ProxyProtocolParser`, extracts the real client `EndPoint`, passes it to `ConnectionGuard.TryAccept`, and injects any leftover bytes into the `Connection` via `InjectPreReadBytes`.

### 3. Bounded Accept Process Channel (`TcpListener.ProcessChannel.cs`)

- Accepted connections are written into a `Channel.CreateBounded<IConnection>` sized to `NetworkSocketOptions.ProcessChannelCapacity` (`256`).
- While the channel is full, newly accepted sockets are closed before the limiter is consulted. If `TryWrite` still returns `false`, the connection is disconnected, which releases its limiter slot.
- During `Deactivate`, the listener waits up to `NetworkSocketOptions.ProcessChannelDrainTimeout` (`5000` ms) for queued accepts to drain gracefully.
- Optional CPU pinning for the dispatch consumer thread is supported via `NetworkSocketOptions.DispatchProcessorAffinity` (default `-1`).

## Related APIs

- [Datagram Listener](./datagram-listener.md)
- [WebSocket Binding](../hosting/websocket-binding.md)
- [Protocol](./protocol.md)
- [Network Socket Options](../options/network/network-socket-options.md)
- [Connection Guard](./connection/connection-guard.md)
