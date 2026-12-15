---
title: Nalix in Carbon
description: How Carbon, an open-source 2.5D MMORPG, uses Nalix in production - hosting, packet contracts and handlers, TCP plus UDP transports, and the SDK client.
section: Guides
---

[Carbon](https://github.com/ppn-systems/carbon) is an open-source 2.5D multiplayer RPG built on Nalix. It is the largest real project that uses the framework, so it is a good place to see how the pieces in these docs fit together. This page follows one player action, a step of movement, from the client to the server and back, and links each stop to the page that documents it.

:::note[Scope]
This page is about how Carbon uses Nalix, not about the game. For gameplay, read the [Carbon README](https://github.com/ppn-systems/carbon#readme). Everything below is taken from the Carbon source (`ARCHITECTURE.md`, `server/` and `desktop/`); the code can change, so check the repository for the current details.
:::

## The shape of the system

Carbon keeps the wire types in one shared layer and lets the server and the desktop client depend on it, never on each other.

```mermaid
flowchart LR
    contracts["contracts/<br/>packets and opcodes"]
    engine["engine/<br/>game simulation"]
    server["server/<br/>Carbon.Host"]
    desktop["desktop/<br/>Carbon.Desktop"]

    contracts --> engine
    contracts --> server
    contracts --> desktop
    engine --> server
    engine --> desktop
    desktop -- "Nalix.SDK" --> server
```

| Carbon part | Nalix packages it uses | What it does |
| :--- | :--- | :--- |
| `contracts/` | `Nalix.Codec`, `Nalix.Abstractions` | Packet classes and opcode ranges shared by both sides |
| `server/Carbon.Host` | `Nalix.Hosting`, `Nalix.Network`, `Nalix.Runtime` | Builds the `NetworkApplication`, binds the transports, runs the world tick |
| `server/Carbon.Handlers` | `Nalix.Runtime` | Stateless packet handlers that hand work to the game services |
| `desktop/Carbon.Desktop.Networking` | `Nalix.SDK` | TCP and UDP sessions, resume, time sync |

## 1. Define the packet once

A packet is a plain class in the shared `contracts/` layer. The movement input that the client streams every tick looks like this (trimmed):

```csharp
[Packet]
[GenerateFormatter]
[SerializePackable(SerializeLayout.Explicit)]
public sealed partial class EntityMoveInput : PacketBase<EntityMoveInput>, IPacketStaticOpcode
{
    public static ushort StaticOpCode => EntityOpCode.MoveInput;

    [SerializeOrder(0)] public uint ClientTick { get; set; }
    [SerializeOrder(1)] public float DirectionX { get; set; }
    [SerializeOrder(2)] public float DirectionY { get; set; }
    [SerializeOrder(3)] public bool Sprint { get; set; }
    [SerializeOrder(4)] public bool Jump { get; set; }
}
```

`[SerializeOrder]` fixes the field order on the wire, and `[GenerateFormatter]` has the source generator write the formatter at build time, so there is no reflection on the hot path. Carbon splits opcodes into ranges per area (identity, maps, entities, items, social), which keeps a large protocol readable.

Read more: [Packet contracts](../api/abstractions/packet-contracts.md), [Serialization basics](../api/codec/serialization/serialization-basics.md), [How packets work](../concepts/how-packets-work.md).

## 2. Build the host and bind the transports

`Carbon.Host` builds one `NetworkApplication`. It turns on the built-in features it needs, registers its handlers, then binds three listeners that share the same protocol:

```csharp
INetworkApplicationBuilder builder = NetworkApplication.CreateBuilder()
    .UseLogger(logger)
    .UseSessions()
    .UseGroups()
    .UseTimeSync()
    .UseSystemControl()
    .UseSecureConnections();

builder = builder.MapTcp<DefaultProtocol>().Bind()
    .MapDatagram<DefaultProtocol>().OnPort(options.UdpPort).Bind();
// An optional MapWebSocket<DefaultProtocol>() binding is added when WebSocket is enabled.
```

The server seeds its tuned defaults into the Nalix configuration on first run: a TCP port, a WebSocket port, datagram session limits, and a `ConnectionGuardOptions` cap on packets per second per connection. Players never see these values, but they are the knobs that keep one misbehaving client from hurting the others.

Read more: [Network application](../api/hosting/network-application.md), [TCP listener](../api/network/tcp-listener.md), [Datagram listener](../api/network/datagram-listener.md), [Network socket options](../api/options/network/network-socket-options.md).

## 3. Handle packets, and keep handlers thin

Handlers are classes marked `[PacketHandler]`. Each method declares its opcode, the permission it needs and, where it matters, how it is delivered:

```csharp
[PacketOpcode(EntityOpCode.MoveInput)]
[PacketPermission(PermissionLevel.USER)]
[PacketDelivery(DeliveryMethod.UnreliableSequenced, 1)]
public ValueTask HandleMoveInputAsync(IPacketContext<EntityMoveInput> context)
{
    // validate, then enqueue for the next world tick
}
```

The handler does not touch game state. It resolves the logical connection and puts the input on a queue; the world applies it at the next fixed tick. Combat works the same way: the client sends an attack input, the server validates and decides the result, and every player sees the same outcome. Lower-volume actions, such as picking up loot, add a `[PacketRateLimit]` on the handler.

Read more: [Packet handlers](./application/packet-handlers.md), [Permission level](../api/security/permission-level.md), [Middleware usage](./application/middleware-usage.md).

## 4. Use TCP and UDP for what each is good at

Carbon sends reliable game state over TCP and latency-sensitive traffic over UDP, and it maps both to one logical session.

| Traffic | Transport | Delivery |
| :--- | :--- | :--- |
| Login, characters, inventory, map chunks, spawns | TCP | Reliable, ordered |
| Movement input (client to server) and entity delta batches (server to client) | UDP | Unreliable, sequenced |
| Attack input and combat hits | UDP | Reliable, unordered |

The UDP side is not open to anyone. The client first completes the TCP handshake, which gives both sides an encrypted session; the server then issues a datagram ticket over that session, and the UDP packets are protected with an authenticated cipher. If UDP is blocked by a firewall, the client keeps playing over TCP only. Closing the TCP connection also closes the paired UDP connection, but a UDP drop alone does not kick the player.

Read more: [Datagram server](./networking/datagram-server.md), [Datagram security](./networking/datagram-security.md), [Handshake](../api/security/handshake.md).

## 5. Tick the world and push state out

The world does not react to each packet. A `PeriodicTimer` drives a fixed tick: it drains the queued commands, runs AI, physics and gameplay, collects the changes that each player can see, and sends them as one entity delta batch. Outgoing packets are rented from pools instead of allocated, because the tick path must not create garbage.

Read more: [Packet pooling](../api/runtime/pooling/packet-pooling.md), [Object pooling](../api/framework/memory/object-pooling.md).

## 6. Connect the client with the SDK

The desktop client opens a `TcpSession` with options that match a long-lived game connection: encrypted requests by default, keep-alive probes, session resume with a fallback to a fresh handshake, and time synchronization. It then binds a `DatagramSession` on top of the TCP session:

```csharp
TcpSession tcp = new(new TransportOptions
{
    Address = host,
    Port = tcpPort,
    EncryptRequestsByDefault = true,
    KeepAliveIntervalMillis = 15_000,
    ResumeEnabled = true,
    ResumeFallbackToHandshake = true,
    TimeSyncEnabled = true,
});

await tcp.ConnectWithResumeAsync(host, tcpPort, ct);

DatagramSession udp = new(tcp);
await udp.ConnectAsync(host, null, ct);   // on failure, stay on TCP only
```

Because the server is authoritative, the client predicts its own movement locally and corrects it when the server's snapshot arrives; other players are interpolated from the last snapshots. This is game code on top of Nalix, not part of Nalix itself.

Read more: [TCP session](../api/sdk/tcp-session.md), [Datagram session](../api/sdk/datagram-session.md), [Resume extensions](../api/sdk/resume-extensions.md), [Connecting clients](./networking/connecting-clients.md).

:::note[Browser client]
Carbon's server can also bind a WebSocket listener, and its `wasm/` folder is reserved for a browser client. At the time of writing that client is not built yet. For a working browser setup with Nalix, see [Blazor WebAssembly](./blazor-wasm.md).
:::

## What to take from it

- Put packets in a shared project and let both sides reference it.
- Keep handlers thin: validate, enqueue, return.
- Use one logical session over several transports, and pick the delivery mode per packet.
- Authenticate the datagram channel through the encrypted stream session instead of trusting raw UDP.
- Treat pools and connection limits as part of the design, not as later tuning.
