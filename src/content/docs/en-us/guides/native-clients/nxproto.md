---
title: NxProto
description: NxProto reads the C# packet contracts of a Nalix application and generates the same packets for C, Rust and TypeScript, so clients outside .NET need no hand-written serialization.
section: Guides
---

**NxProto** reads the packets you declared in C# and writes the same packets for C, Rust and TypeScript. You keep one definition, and no client needs hand-written serialization.

## 1. Declare the packets in C#

Put the packets in a class library that the server references. The project needs `Nalix.Abstractions` and `Nalix.Codec`:

```csharp
using Nalix.Abstractions.Networking.Packets;
using Nalix.Abstractions.Serialization;
using Nalix.Codec.DataFrames;

namespace Chat.Contracts.Packets;

public enum LoginStatus : byte
{
    Accepted = 0,
    WrongPassword = 1,
    Banned = 2
}

/// <summary>Signs a user in. Answered by a LoginReply.</summary>
[Packet]
[GenerateFormatter]
[SerializePackable(SerializeLayout.Explicit)]
public sealed partial class LoginRequest : PacketBase<LoginRequest>, IPacketStaticOpcode
{
    public static ushort StaticOpCode => 0x1001;

    [SerializeOrder(0)]
    public string User { get; set; } = "";

    [SerializeOrder(1)]
    public string Password { get; set; } = "";
}

/// <summary>Answers a LoginRequest.</summary>
[Packet]
[GenerateFormatter]
[SerializePackable(SerializeLayout.Explicit)]
public sealed partial class LoginReply : PacketBase<LoginReply>, IPacketStaticOpcode
{
    public static ushort StaticOpCode => 0x1002;

    [SerializeOrder(0)]
    public LoginStatus Status { get; set; }

    [SerializeOrder(1)]
    public Guid UserId { get; set; }
}
```

The client pages also use `ChatMessage`, `HistoryQuery` and `HistoryItem`. The complete project is [examples/contracts](https://github.com/ppn-systems/nalix-native/tree/main/examples/contracts) in the Nalix Native repository.

- NxProto takes every class with `[Packet]` that is not abstract or generic.
- Opcodes up to `0x00FF` belong to Nalix. Start yours above.
- `<summary>` comments are copied into the generated code.
- A packet that implements `IPacketStreamable` can be streamed. Give its `IsEndOfStream` a `[SerializeOrder]` too.

On the server, handle them like any other packet:

```csharp
using Chat.Contracts.Packets;
using Nalix.Abstractions.Networking.Packets;
using Nalix.Abstractions.Security;

[PacketHandler("Chat")]
public static class ChatHandlers
{
    [PacketPermission(PermissionLevel.NONE)]
    [PacketOpcode(0x1001)]
    public static ValueTask<LoginReply> LoginAsync(IPacketContext<LoginRequest> context) =>
        ValueTask.FromResult(context.Packet.Password == "secret"
            ? new LoginReply { Status = LoginStatus.Accepted, UserId = Guid.NewGuid() }
            : new LoginReply { Status = LoginStatus.WrongPassword });
}
```

## 2. Get NxProto

Download `nxproto` for Linux x64, Linux ARM64 or Windows x64 from the [releases](https://github.com/ppn-systems/nalix-native/releases). It is a single program without an installer. The .NET 10 SDK has to be installed, because NxProto asks it how your project is compiled.

On macOS, run it from the source code. Use `dotnet run --project nxproto/src/NxProto --` in place of `nxproto` below:

```bash
git clone --branch v0.3.0 https://github.com/ppn-systems/nalix-native.git
cd nalix-native
```

## 3. Generate the code

Restore the project once, then name the languages you want and where the files go:

```bash
dotnet restore Chat.Contracts/Chat.Contracts.csproj
nxproto Chat.Contracts/Chat.Contracts.csproj --ts web/generated --rust game/generated --c device/generated
```

| Language | Files |
| :--- | :--- |
| TypeScript | `packets.ts` in `src`, `packets.test.ts` in `tests` |
| Rust | `packets.rs`, `packets_client.rs` and `packets_tests.rs` in `src` |
| C | `packets.h` and `packets_client.h` in `include`, `packets.c` and `packets_client.c` in `src`, `packets_test.c` in `tests` |

The `packets_client` files connect the packets to the Rust and C client. The test files check that every packet survives a round trip.

Do not edit the generated files. Run NxProto again when a contract changes, and update server and clients together.

NxProto also reads an assembly: pass a `.dll` from the output of `dotnet publish`, which has its dependencies next to it.

:::note[In a build script]
NxProto exits with `0` on success, `1` when generating failed and `2` when the arguments are wrong. It reports every problem in the contracts at once and writes nothing then.
:::

## How the names look

| C# | TypeScript | Rust | C |
| :--- | :--- | :--- | :--- |
| `new ChatMessage { Text = … }` | `new ChatMessage({ text })` | `ChatMessage { text, ..Default::default() }` | `chat_message_init(&chat)` |
| `SentAt` | `sentAt` | `sent_at` | `sent_at` |
| `LoginStatus.WrongPassword` | `LoginStatus.WrongPassword` | `LoginStatus::WRONG_PASSWORD` | `LOGIN_STATUS_WRONG_PASSWORD` |

## Common types

| C# | TypeScript | Rust | C |
| :--- | :--- | :--- | :--- |
| `int` | `number` | `i32` | `int32_t` |
| `long` | `bigint` | `i64` | `int64_t` |
| `string` | `string` | `String` | `Text` |
| `byte[]` | `Uint8Array` | `Vec<u8>` | `ByteArray` |
| `DateTime` | `Date` | `DateTime` | `DateTime` |
| `Guid` | `string` | `Guid` | `Guid` |
| `List<T>`, `T[]` | `T[]` | `Vec<T>` | `Int32Array`, `TextArray`, … |
| `T?` of a value type | `T \| null` | `Option<T>` | `OptionalInt32`, … |

- Send `DateTime` values in UTC. The clients read every kind as UTC.
- TypeScript and Rust read a null string or collection as an empty one.
- NxProto stops at a type it does not support and names the member.

All types are in the [type mapping](https://github.com/ppn-systems/nalix-native/blob/main/docs/type-mapping.md). For the bytes on the wire, see the [Binary Specification](../../concepts/internals/binary-spec.md).

## Next steps

- [TypeScript client](./typescript.md)
- [Rust client](./rust.md)
- [C library](./c.md)
