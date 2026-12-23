---
title: Clients Outside .NET
description: Nalix Native connects applications that are not written in .NET to a Nalix server, with clients for TypeScript, Rust and C, and NxProto, which generates their packet code from your C# contracts.
section: Guides
---

**Nalix Native** connects applications that are not written in .NET to a Nalix server. They use the same sessions, encryption and packet types as `Nalix.SDK`, so the server needs no changes for them.

- **Source code:** [github.com/ppn-systems/nalix-native](https://github.com/ppn-systems/nalix-native) (Apache 2.0)
- **Downloads:** [releases](https://github.com/ppn-systems/nalix-native/releases)

These pages describe version 0.3.0, which targets Nalix 14.4.5.

:::tip[Writing the client in .NET?]
Use `Nalix.SDK` instead, also for Blazor and Godot: see [Client Sessions](../networking/connecting-clients.md). Unity is the exception: it does not run .NET 10, which the SDK needs, so it has to call the [C library](./c.md).
:::

## Choose a client

| Your application | Use | Get it from |
| :--- | :--- | :--- |
| Web page, Node.js 22 or later | [TypeScript client](./typescript.md) | npm: `@ppnsys/nalix-sdk` |
| Rust | [Rust client](./rust.md) | crates.io: `nalix-native` |
| C, C++, Go, Swift, Kotlin, Python, a game engine | [C library](./c.md) | `libnalix` in the releases |

The Rust client and the C library are the same core. [NxProto](./nxproto.md) is the tool that goes with all of them: it turns your C# packets into code for C, Rust and TypeScript.

```mermaid
flowchart LR
    Contracts["C# packet contracts"] --> NxProto["NxProto"]
    NxProto --> Code["Packet code in C, Rust, TypeScript"]
    Code --> Client["Nalix Native client"]
    Client --> Server["Nalix server"]
```

## What the clients can do

| | TypeScript | Rust and C |
| :--- | :--- | :--- |
| WebSocket (`ws://`, `wss://`) | Yes | Yes |
| TCP (`tcp://`) | No | Yes |
| UDP | No | No |
| X25519 handshake, encryption, replay protection, rekey | Yes | Yes |
| Session resume and automatic reconnect | Yes | Yes |
| Requests, streams of replies, pushes from the server | Yes | Yes |

For UDP, use `DatagramSession` of `Nalix.SDK`.

## Platforms

| Platform | How well it is tested |
| :--- | :--- |
| Linux x64, Node.js | Automated tests, also against a real Nalix server |
| Linux ARM64, Windows x64, macOS ARM64 | Automated tests without a server |
| Browsers | Same code as on Node.js. The project's CI does not run a browser. |
| Android ARM64, iOS ARM64 | Built only, not run on a device. You build the library yourself. |

The 0.3.0 release has `libnalix` for Linux x64, Linux ARM64, Windows x64 and macOS (ARM64 and x64). `nxproto` is there for Linux and Windows only. On macOS, [run it from the source code](./nxproto.md#2-get-nxproto).

## Prepare the server

The clients start with the Nalix handshake, so the server has to allow it. This server listens on both transports:

```csharp
using Nalix.Hosting;
using Nalix.Hosting.Protocols;

await using NetworkApplication app = NetworkApplication.CreateBuilder()
    .UseSecureConnections()
    .UseSessions()
    .UseTimeSync()
    .MapHandlers(typeof(ChatHandlers))
    .MapTcp<DefaultProtocol>().OnPort(57206).Bind()
    .MapWebSocket<DefaultProtocol>().OnPort(57207).WithPath("/ws/").Bind()
    .Build();

await app.RunAsync();
```

| Call | Needed for |
| :--- | :--- |
| `UseSecureConnections()` | The handshake. Always required. |
| `UseSessions()` | Resuming a session after a lost connection |
| `UseTimeSync()` | Time synchronization |
| `MapWebSocket<T>()` | Browsers and Node.js |

Session resume needs Nalix 14.4.4 or later on the server. With an older one the clients run a full handshake instead.

## Trust the server key

The handshake protects the connection only if the client knows it is talking to your server. Two ways to decide that:

- **Pin the key** (recommended). Print `HandshakeHandlers.ServerPublicKey` (namespace `Nalix.Runtime.Handlers`) on the server after `Build()`: 64 hexadecimal characters, which are the 32 bytes the client needs. The key is public, so it can ship with the client.
- **Trust on first use** (default). The client accepts the first key it sees. It cannot detect an attacker who is already in the middle of that first connection.

:::warning[The handshake does not tell you who the user is]
It proves the identity of the server and encrypts the connection. Sign users in with a packet of your own afterwards.
:::

## Next steps

1. [Generate packet code with NxProto](./nxproto.md)
2. Connect from [TypeScript](./typescript.md), [Rust](./rust.md) or [C](./c.md)

Going deeper, in the Nalix Native repository: [type mapping](https://github.com/ppn-systems/nalix-native/blob/main/docs/type-mapping.md), [protocol](https://github.com/ppn-systems/nalix-native/blob/main/docs/protocol.md) and [compatibility](https://github.com/ppn-systems/nalix-native/blob/main/docs/compatibility.md).
