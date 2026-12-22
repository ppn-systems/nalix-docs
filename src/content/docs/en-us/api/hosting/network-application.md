---
title: Network Application
description: API reference for NetworkApplication, INetworkApplicationBuilder, IProtocolBindingBuilder, DefaultProtocol, and NetworkApplicationBuilderExtensions in Nalix.Hosting.
section: API Reference
package: Nalix.Hosting
---

**Namespaces:** `Nalix.Hosting`, `Nalix.Hosting.Protocols`  
**Assembly:** `Nalix.Hosting`

`Nalix.Hosting` provides a Microsoft-style fluent builder (`INetworkApplicationBuilder` / `NetworkApplicationBuilder`) and server host (`NetworkApplication`) that orchestrate configuration loading, dependency registration, compile-time packet handler wiring, and multi-transport listener lifecycles (TCP, datagram (NDP over UDP), and WebSocket), plus custom listeners added with `AddListener`.

## Source Mapping

- `src/Nalix.Hosting/NetworkApplication.cs`
- `src/Nalix.Hosting/INetworkApplicationBuilder.cs`
- `src/Nalix.Hosting/NetworkApplicationBuilder.cs`
- `src/Nalix.Hosting/NetworkApplicationBuilder.Extensions.cs`
- `src/Nalix.Hosting/IProtocolBindingBuilder.cs`
- `src/Nalix.Hosting/IWebSocketBindingBuilder.cs`
- `src/Nalix.Hosting/Protocols/DefaultProtocol.cs`
- `src/Nalix.Hosting/Protocols/DefaultFrameProcessor.cs`
- `src/Nalix.Hosting/Protocols/DefaultOpCodeExtractor.cs`
- `src/Nalix.Runtime/Handlers/DatagramTicketHandlers.cs`

## Startup & Lifecycle Flow

```mermaid
flowchart LR
    subgraph Phase1["1. Fluent Configuration"]
        CB["NetworkApplication.CreateBuilder()"] --> Opts["Configure<TOptions>() / UseLogger()"]
        Opts --> Feat["UseSecureConnections() / UseSessions() / UseGroups()"]
        Feat --> Map["MapHandlers<THandler>() / RegisterScoped<T>()"]
        Map --> Bind["MapTcp<T>() / MapDatagram<T>() / MapWebSocket<T>().Bind()"]
    end

    subgraph Phase2["2. Build()"]
        Bind --> Bld["Build()"]
        Bld --> RegPkt["RegisterPacketRegistry() + ApplyOptions()"]
        RegPkt --> Factories["Capture Dispatch & Listener Factories"]
    end

    subgraph Phase3["3. ActivateAsync() / RunAsync()"]
        Factories --> Prep["Register Logger, Hub, Guard, BufferPool, ObjectPool"]
        Prep --> Disp["Create & Activate IPacketDispatch"]
        Disp --> Listen["Construct & Activate TCP / Datagram / WebSocket / custom Listeners"]
    end
```

## `NetworkApplication` Reference

```csharp
public sealed class NetworkApplication : IActivatableAsync, IAsyncDisposable
{
    public static NetworkApplicationBuilder CreateBuilder();
    public static NetworkApplication CreateMinimal(ushort? port = null);

    public Task RunAsync(CancellationToken cancellationToken = default);
    public Task ActivateAsync(CancellationToken cancellationToken = default);
    public Task DeactivateAsync(CancellationToken cancellationToken = default);
    public ValueTask DisposeAsync();
    public void Dispose();
}
```

### Method Details

| Method | Description |
| :--- | :--- |
| `CreateBuilder()` | Creates a new `NetworkApplicationBuilder` initialized with an empty `HostingBuilderContext`. |
| `CreateMinimal(ushort? port = null)` | Creates a ready-to-run `NetworkApplication` bound to `MapTcp<DefaultProtocol>()` on `port` (or `NetworkSocketOptions.Port` when `null`). Note: runtime assembly scanning is omitted for Native AOT safety; handlers are resolved via the compile-time `PacketHandlerRegistry` or `MapHandlers<T>()`. |
| `ActivateAsync(CancellationToken)` | Acquires the lifecycle gate, invokes `PrepareCallbacks` (registering `ILogger`, `IConnectionHub`, `IConnectionGuard`, `IBufferPoolManager`, and `IObjectPoolManager`), creates and activates `IPacketDispatch`, constructs each bound listener (`TcpServerListener`, `DatagramListener`, `WebSocketServerListener`, plus any listener added through `AddListener`), registers them in `ReportRegistry`, and activates them. Rolls back partial activation on failure. |
| `RunAsync(CancellationToken)` | Calls `ActivateAsync(cancellationToken)`, waits until `cancellationToken` is canceled or the application is disposed, and guarantees `DeactivateAsync(CancellationToken.None)` in a `finally` block. |
| `DeactivateAsync(CancellationToken)` | Waits up to `HostingOptions.GracefulDrainTimeoutMs` for packets still pending on connections that implement `IConnectionPendingPackets`, deactivates and disposes all listeners in reverse registration order, closes the remaining connections, disposes all protocols in reverse order, deactivates `IPacketDispatch`, and awaits `TaskManager.WaitGroupAsync("net/*", ct)` and `WaitGroupAsync("time/*", ct)` so no background workers leak across restarts. |
| `DisposeAsync()` / `Dispose()` | Idempotently invokes `DeactivateAsync(CancellationToken.None)` and ends a pending `RunAsync`. `ActivateAsync` throws `ObjectDisposedException` afterwards. |

---

## `INetworkApplicationBuilder` Reference

### Core Builder Methods

| Method | Description |
| :--- | :--- |
| `Configure<TOptions>(Action<TOptions>)` | Queues a configuration mutator for `TOptions : ConfigurationLoader, new()`. During `Build()`, resolves `ConfigurationManager.Instance.Get<TOptions>()`, runs the delegate, calls `Validate()` if `TOptions` implements `IValidatableConfiguration` (once the delegates of every `Configure` call have run, so only the final values must be valid), and marks the option type as manually configured. |
| `ConfigureDispatchOptions(Action<PacketDispatchOptions<IPacket>>)` | Registers a callback to configure middleware, rate limiters, handler result stages, or custom error handling on [PacketDispatchOptions&lt;IPacket&gt;](../options/runtime/packet-dispatch-options.md). |
| `ConfigureDispatch(Func<Action<PacketDispatchOptions<IPacket>>, IPacketDispatch>)` | Replaces the default `PacketDispatchChannel` with a custom `IPacketDispatch` implementation (e.g., synchronous `PacketRouter`). |
| `UseLogger(ILogger)` | Registers `logger` into `InstanceManager` immediately and attaches the internal `DiagnosticChannel` event listener. |
| `UseConnectionHub(IConnectionHub)` | Registers a custom `IConnectionHub` (and `IConnectionBroadcaster` if implemented). When omitted, a default `ConnectionHub` is created during `ActivateAsync`. |
| `UseConnectionGuard(IConnectionGuard)` | Registers a custom `IConnectionGuard` (and `IProofOfWorkPolicy` if implemented). When omitted, a default `ConnectionGuard` is created during `ActivateAsync`. |
| `UseBufferPoolManager(IBufferPoolManager)` | Registers a custom `IBufferPoolManager` and binds `BufferLease.ByteArrayPool`. |
| `UseObjectPoolManager(IObjectPoolManager)` | Registers a custom `IObjectPoolManager`. An `ObjectPoolManager` also becomes `ObjectPoolManager.Shared` and serves every pool. Any other implementation serves packets (`PacketRegistry`) and buffer leases (`BufferLease`), while the pools inside the framework keep using `ObjectPoolManager.Shared`; it must call `IPoolRentable.OnRent()` on every rented object that supports it and `IPoolable.ResetForPool()` on every returned one. |
| `RegisterScoped<TService>(Func<IPacketScope, TService>)` | Registers a per-packet scoped service factory (`where TService : class`) in `ScopedServiceRegistry.Instance` for `[FromScope]` handler parameters. |
| `ScopedServiceRegistry.TryGetFactory(Type, out Func<IPacketScope, object>?)` | Public method of `ScopedServiceRegistry` (not of the builder): looks up the factory registered for a service type; returns `true` and the factory if found, otherwise `false` and `null`. `PacketScope` uses it to resolve `[FromScope]` services. |
| `MapHandlers<THandler>()` | Validates and registers a `[PacketHandler]` class constructed via `InstanceManager.Instance.CreateInstanceWithInjection(typeof(THandler))`. |
| `MapHandlers<THandler>(Func<THandler>)` | Validates and registers a `[PacketHandler]` class constructed via an explicit factory delegate. |
| `MapHandlers(Type)` | Validates and registers a `[PacketHandler]` type directly (supports static handler classes). |
| `MapTcp<TProtocol>()` | Begins a fluent TCP listener binding (`IProtocolBindingBuilder`) for `TProtocol : class, IProtocol`. |
| `MapDatagram<TProtocol>()` | Begins a fluent datagram (NDP over UDP) listener binding (`IProtocolBindingBuilder`) for `TProtocol : class, IProtocol`. Also maps `DatagramTicketHandlers`, through which clients request a ticket over an established TCP or WebSocket session. Throws `InvalidOperationException` when called more than once: tickets are issued by a single listener. |
| `AddListener(Func<IListener>)` | Adds a listener created on activation and activated/deactivated together with the protocol listeners, for extensions that run their own sockets (for example a raw UDP relay). |
| `MapWebSocket<TProtocol>()` | Begins a fluent WebSocket listener binding ([IWebSocketBindingBuilder](./websocket-binding.md)) for `TProtocol : class, IProtocol`. |
| `Build()` | Applies options, registers the compile-time packet registry, and returns a configured `NetworkApplication`. |

:::warning[Obsolete Binding Methods]
`ListenTcp<TProtocol>()` and `ListenWebSocket<TProtocol>()` are marked `[Obsolete]` in `INetworkApplicationBuilder`. Always use `MapTcp<TProtocol>()` and `MapWebSocket<TProtocol>()` in new code. `ListenUdp<TProtocol>()` and `MapUdp<TProtocol>()` no longer exist; use `MapDatagram<TProtocol>()`.
:::

:::note[Datagram sessions outlive their stream connection]
A datagram session copies the user, permission level and secret of its stream connection when the ticket is issued and then lives on its own: disconnecting the stream connection does not close it. To kick a user, also disconnect the `DatagramConnection` instances whose `StreamConnectionId` matches (`INetworkApplicationBuilder.cs`, `MapDatagram` remarks).
:::

---

## Feature Extension Methods (`NetworkApplicationBuilderExtensions`)

`Nalix.Hosting` provides opt-in extension methods on `INetworkApplicationBuilder` for built-in runtime subsystems:

| Extension Method | Registered Handlers & Services |
| :--- | :--- |
| `UseTimeSync()` | Maps `SystemTimeSyncHandlers` (`ControlType.TIMESYNCREQUEST`). |
| `UseSystemControl()` | Idempotently maps `SystemControlHandlers` (`PING`, `DISCONNECT`, `CIPHER_UPDATE`, `PUBLIC_KEY_REQUEST`, etc.). |
| `UseSecureConnections(string? certificatePath = null)` | Registers `FileCertificateStore` as `ICertificateStore` (if none exists), idempotently maps `HandshakeHandlers`, `ProofOfWorkHandlers`, and `SystemControlHandlers`, and initializes the static X25519 server certificate (`HandshakeHandlers.SetCertificatePath(certificatePath)` or `HandshakeHandlers.Initialize()`). |
| `UseSessions()` | Maps `SessionHandlers` and makes `Build()` register `ISessionService` (`SessionService`) and `SessionPersistenceObserver`, so `UseSessionService`, `UseSessionStore` and `UseSessionFactory` apply whether they are called before or after it. |
| `UseGroups()` | Calls `ServiceRegistrar.RegisterGroups()` to register `IConnectionGroupRegistry` (`InMemoryGroupStore`) and `GroupMembershipObserver`. |
| `UseSessionService(SessionService)` | Registers a custom `SessionService` instance as `ISessionService`. |
| `UseSessionStore(ISessionStore)` | Registers a custom `ISessionStore` backing store (e.g., Redis) for `SessionService`. |
| `UseSessionFactory(ISessionFactory)` | Registers a custom `ISessionFactory` for `SessionService`. |

---

## `IProtocolBindingBuilder` Reference (TCP & Datagram)

`MapTcp<TProtocol>()` and `MapDatagram<TProtocol>()` return an `IProtocolBindingBuilder`:

```csharp
public interface IProtocolBindingBuilder
{
    IProtocolBindingBuilder OnPort(ushort port);
    IProtocolBindingBuilder WithFactory(Func<IPacketDispatch, IProtocol> factory);
    INetworkApplicationBuilder Bind();
}
```

| Method | Description |
| :--- | :--- |
| `OnPort(ushort port)` | Sets the port to listen on, overriding the default from `NetworkSocketOptions`. For a datagram binding that never calls `OnPort`, the listener is created with port `0` (`builder.Port ?? 0`), so the OS picks a free port; the chosen port is advertised to clients in the ticket (`DatagramListener.Port`). |
| `WithFactory(Func<IPacketDispatch, IProtocol>)` | Supplies a custom factory to instantiate `TProtocol`. When omitted, `NetworkApplicationBuilder` automatically resolves constructors matching `(ILogger, IPacketDispatch)`, `(IPacketDispatch, ILogger)`, `(IPacketDispatch)`, or `()`. |
| `Bind()` | Finalizes the binding and returns the parent `INetworkApplicationBuilder`. |

`WithMode(OperatingMode)` and `WithAuthentication(...)` were removed together with the UDP listeners; the datagram listener always authenticates each datagram with the AEAD protection created by `ChaCha20Poly1305DatagramProtectionFactory` and admits sessions through `IConnectionGuard`.

---

## `DefaultProtocol` Reference

For applications that route all frames directly into `IPacketDispatch` without custom protocol-level state machines, `Nalix.Hosting.Protocols.DefaultProtocol` eliminates the need to write a custom `Protocol` subclass:

```csharp
[Injectable]
public sealed class DefaultProtocol : Protocol
{
    public DefaultProtocol(ILogger logger, IPacketDispatch dispatch);
    public override IFrameProcessor FrameProcessor { get; }
    public override IOpCodeExtractor OpCodeExtractor { get; }
    public override bool SupportsInlinePostProcessing { get; }
    public override void ProcessMessage(object? sender, IConnectionEventArgs args);
}
```

- Sets `IsAccepting = true` and `KeepConnectionOpen = true` on construction.
- `SupportsInlinePostProcessing` returns `KeepConnectionOpen` (`true`), so post-processing, which only counts the message, runs where the send completed instead of costing a thread-pool hop per sent message.
- Uses `DefaultFrameProcessor` and `DefaultOpCodeExtractor` (reading `payload.AsHeaderRef().OpCode` from `PacketHeader`).
- `DefaultFrameProcessor.OnFrameRejected(IConnection, ReadOnlySpan<byte>)` answers a frame the transport dropped under backpressure with a `ControlType.FAIL` / `ProtocolReason.RATE_LIMITED` / `ProtocolAdvice.RETRY` directive flagged `ControlFlags.IS_TRANSIENT`, the same reply the rate-limit middleware sends. The directive carries the request's sequence id and `Arg0` holds its opcode, so the client can match it to the pending request and retry. At most one reply is sent per connection within `DirectiveGuardOptions.DefaultCooldownMs`; frames rejected inside that window stay unanswered. The directive is not encrypted.
- Forwards `args.Lease` and `args.Connection` directly to `_dispatch.HandlePacket(args.Lease, args.Connection)`.

---

## Production Usage Example

```csharp
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Logging;
using Nalix.Hosting;
using Nalix.Hosting.Protocols;
using Nalix.Network.Options;
using Nalix.Runtime.Middleware.Standard;

public static class Program
{
    public static async Task Main(string[] args)
    {
        using ILoggerFactory loggerFactory = LoggerFactory.Create(b => b.AddConsole());
        ILogger logger = loggerFactory.CreateLogger("GameServer");

        await using NetworkApplication app = NetworkApplication.CreateBuilder()
            .UseLogger(logger)
            .Configure<NetworkSocketOptions>(opt =>
            {
                opt.Port = 57206;
                opt.EnableDualStack = true;
            })
            .UseSecureConnections()
            .UseSessions()
            .UseGroups()
            .UseTimeSync()
            .ConfigureDispatchOptions(dispatch =>
            {
                dispatch.WithMiddleware(new RateLimitMiddleware());
            })
            .MapHandlers<PlayerController>()
            .MapTcp<DefaultProtocol>().OnPort(57206).Bind()
            .MapDatagram<DefaultProtocol>().OnPort(57207).Bind()
            .Build();

        using CancellationTokenSource cts = new();
        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            cts.Cancel();
        };

        await app.RunAsync(cts.Token);
    }
}
```

## Related APIs

- [WebSocket Hosting Binding](./websocket-binding.md)
- [Hosting Options](../options/hosting/hosting-options.md)
- [Protocol](../network/protocol.md)
- [TCP Listener](../network/tcp-listener.md)
- [Datagram Listener](../network/datagram-listener.md)
- [Packet Dispatch Channel & Router](../runtime/routing/dispatch-channel-and-router.md)
- [Packet Dispatch Options](../options/runtime/packet-dispatch-options.md)
