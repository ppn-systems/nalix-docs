---
title: Connection Extensions
description: Reference for ConnectionExtensions and ConnectionUserExtensions in Nalix.Runtime.Extensions — packet sending, control directives, zero-copy broadcasting, and user-group routing.
section: API Reference
package: Nalix.Runtime
---

**Namespace:** `Nalix.Runtime.Extensions`  
**Assembly:** `Nalix.Runtime`

`ConnectionExtensions` (`public static partial class ConnectionExtensions`, `src/Nalix.Runtime/Extensions/ConnectionExtensions.cs` and `.Broadcast.cs`) and `ConnectionUserExtensions` (`public static class ConnectionUserExtensions`, `src/Nalix.Runtime/Extensions/ConnectionUserExtensions.cs`) provide high-level extension methods on `IConnection`, `IPacketSender`, `IConnectionBroadcaster`, and `IConnectionGroupRegistry` for sending typed packets, emitting control-plane `Directive` frames, broadcasting pre-compressed frames, and routing packets by `UserId`.

## Source Mapping

- `src/Nalix.Runtime/Extensions/ConnectionExtensions.cs`
- `src/Nalix.Runtime/Extensions/ConnectionExtensions.Broadcast.cs`
- `src/Nalix.Runtime/Extensions/ConnectionUserExtensions.cs`

## 1. Direct Connection & Directive Extensions (`ConnectionExtensions.cs`)

```csharp
namespace Nalix.Runtime.Extensions;

public static partial class ConnectionExtensions
{
    public static IConnectionHub? GetHub(this IConnection connection);

    public static ValueTask SendAsync<TPacket>(
        this IConnection connection,
        TPacket packet,
        bool enableEncrypt = true,
        CancellationToken ct = default)
        where TPacket : IPacket;

    public static Task SendAsync(
        this IPacketSender sender,
        ControlType controlType,
        ProtocolReason reason,
        ProtocolAdvice action,
        ControlDirectiveOptions options = default);
}

public readonly record struct ControlDirectiveOptions(
    ControlFlags Flags = ControlFlags.NONE,
    ushort SequenceId = 0,
    uint Arg0 = 0,
    uint Arg1 = 0,
    ushort Arg2 = 0);
```

- **`connection.GetHub()`**: Retrieves the owning `IConnectionHub` stored under `ConnectionAttributes.OwnerHub` in `connection.Attributes` (or `null` if not registered).
- **`connection.SendAsync(packet, enableEncrypt, ct)`**: Serializes `packet`, applies outbound compression (`CompressionOptions`) and encryption (`enableEncrypt`), and transmits over `connection.Transport`. The former `NetworkTransport transport` parameter was removed (the source suppression note reads "only the UDP transport parameter was removed"); a `DatagramConnection` is reached through its own `Transport` (`ReliableOrdered`, channel 0) or `IDatagramTransport.SendAsync(message, method, channel)`.
- **`sender.SendAsync(controlType, reason, action, options)`**: Rents a pooled `Directive` (`0x0008`) via `PacketFactory<Directive>.Acquire()`, initializes it with `ControlDirectiveOptions`, and sends it through `IPacketSender.SendAsync`.

## 2. Packet Broadcast & Group Multicast Extensions (`ConnectionExtensions.Broadcast.cs`)

```csharp
public static partial class ConnectionExtensions
{
    public static Task BroadcastAsync(
        this IConnectionBroadcaster hub,
        IPacket packet,
        bool enableEncrypt = true,
        CancellationToken cancellationToken = default);

    public static Task MulticastAsync(
        this IConnectionBroadcaster hub,
        IConnectionGroupRegistry groupProvider,
        string groupName,
        IPacket packet,
        bool enableEncrypt = true,
        CancellationToken cancellationToken = default);

    public static Task MulticastExceptAsync(
        this IConnectionBroadcaster hub,
        IConnectionGroupRegistry groupProvider,
        string groupName,
        IConnection excludedConnection,
        IPacket packet,
        bool enableEncrypt = true,
        CancellationToken cancellationToken = default);
}
```

- **Serialize & Compress Once, Encrypt Per Connection**: `BroadcastAsync`, `MulticastAsync`, and `MulticastExceptAsync` serialize `packet` into a single `BufferLease` (with `zeroOnDispose: enableEncrypt`) and pre-compress the payload once when `CompressionOptions.Enabled`, `payloadSize >= MinSizeToCompress`, and the payload does not exceed `MaxDecompressedSize` or the LZ4 block limit. If compression saves less than 1/8 of the payload, the raw frame is sent. Each target connection then encrypts the shared frame with its own `Secret` and `Algorithm`.
- **Connections Without a Session Key**: An encrypted broadcast or multicast skips connections that have not finished the handshake.

## 3. User-Mapped Routing Extensions (`ConnectionUserExtensions.cs`)

```csharp
public static class ConnectionUserExtensions
{
    public static Task MapToUserAsync(
        this IConnectionGroupRegistry registry,
        string userId,
        IConnection connection,
        CancellationToken cancellationToken = default);

    public static Task UnmapUserAsync(
        this IConnectionGroupRegistry registry,
        string userId,
        IConnection connection,
        CancellationToken cancellationToken = default);

    public static Task SendToUserAsync(
        this IConnectionBroadcaster hub,
        IConnectionGroupRegistry registry,
        string userId,
        IPacket packet,
        bool enableEncrypt = true,
        CancellationToken cancellationToken = default);

    public static Task SendToUserExceptAsync(
        this IConnectionBroadcaster hub,
        IConnectionGroupRegistry registry,
        string userId,
        IConnection excludedConnection,
        IPacket packet,
        bool enableEncrypt = true,
        CancellationToken cancellationToken = default);
}
```

- `MapToUserAsync` maps the connection into the internal group `"__user_:" + userId` inside `IConnectionGroupRegistry`, then sets `connection.UserId = userId`. A connection belongs to one user at a time: if `UserId` names another user, the connection leaves that user's group first.
- `UnmapUserAsync` removes the connection from the group, then clears `connection.UserId` if it still equals `userId`. If the registry call fails or is canceled, `UserId` is not changed.

## Usage Example

```csharp
using Nalix.Abstractions.Networking.Packets;
using Nalix.Abstractions.Networking.Protocols;
using Nalix.Runtime.Extensions;

// 1. Send a control directive via context.Sender (IPacketSender)
await context.Sender.SendAsync(
    controlType: ControlType.NOTICE,
    reason: ProtocolReason.NONE,
    action: ProtocolAdvice.NONE,
    options: new ControlDirectiveOptions(
        Flags: ControlFlags.NONE,
        SequenceId: context.Packet.Header.SequenceId));

// 2. Send a packet directly on IConnection
await context.Connection.SendAsync(notificationPacket, enableEncrypt: true);
```

## Related APIs

- [Connection](./connection.md)
- [Connection Hub](./connection-hub.md)
- [Packet Sender](../../runtime/routing/packet-sender.md)
