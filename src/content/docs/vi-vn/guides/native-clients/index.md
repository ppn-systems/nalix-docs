---
title: Client ngoài .NET
description: Nalix Native kết nối các ứng dụng không viết bằng .NET với máy chủ Nalix, gồm client cho TypeScript, Rust và C, cùng NxProto để sinh mã gói tin từ contract C#.
section: Guides
---

**Nalix Native** kết nối các ứng dụng không viết bằng .NET với máy chủ Nalix. Chúng dùng cùng kiểu phiên, mã hóa và gói tin với `Nalix.SDK`, nên máy chủ không cần thay đổi gì cho chúng.

- **Mã nguồn:** [github.com/ppn-systems/nalix-native](https://github.com/ppn-systems/nalix-native) (Apache 2.0)
- **Tải về:** [các bản phát hành](https://github.com/ppn-systems/nalix-native/releases)

Các trang này mô tả phiên bản 0.3.0, dành cho Nalix 14.4.5.

:::tip[Bạn viết client bằng .NET?]
Hãy dùng `Nalix.SDK`, kể cả với Blazor và Godot: xem [Phiên kết nối Client](../networking/connecting-clients.md). Unity là ngoại lệ: nó không chạy .NET 10 mà SDK cần, nên phải gọi [thư viện C](./c.md).
:::

## Chọn client

| Ứng dụng của bạn | Dùng | Lấy từ |
| :--- | :--- | :--- |
| Trang web, Node.js 22 trở lên | [Client TypeScript](./typescript.md) | npm: `@ppnsys/nalix-sdk` |
| Rust | [Client Rust](./rust.md) | crates.io: `nalix-native` |
| C, C++, Go, Swift, Kotlin, Python, game engine | [Thư viện C](./c.md) | `libnalix` trong các bản phát hành |

Client Rust và thư viện C dùng chung một lõi. [NxProto](./nxproto.md) là công cụ đi kèm với tất cả: nó chuyển gói tin C# của bạn thành mã C, Rust và TypeScript.

```mermaid
flowchart LR
    Contracts["C# packet contracts"] --> NxProto["NxProto"]
    NxProto --> Code["Packet code in C, Rust, TypeScript"]
    Code --> Client["Nalix Native client"]
    Client --> Server["Nalix server"]
```

## Các client làm được gì

| | TypeScript | Rust và C |
| :--- | :--- | :--- |
| WebSocket (`ws://`, `wss://`) | Có | Có |
| TCP (`tcp://`) | Không | Có |
| UDP | Không | Không |
| Handshake X25519, mã hóa, chống phát lại, đổi khóa | Có | Có |
| Nối lại phiên và tự kết nối lại | Có | Có |
| Request, luồng nhiều câu trả lời, tin máy chủ đẩy về | Có | Có |

Nếu cần UDP, hãy dùng `DatagramSession` của `Nalix.SDK`.

## Nền tảng

| Nền tảng | Mức độ kiểm thử |
| :--- | :--- |
| Linux x64, Node.js | Test tự động, có chạy với máy chủ Nalix thật |
| Linux ARM64, Windows x64, macOS ARM64 | Test tự động, không có máy chủ |
| Trình duyệt | Cùng mã với Node.js. CI của dự án không chạy trình duyệt. |
| Android ARM64, iOS ARM64 | Chỉ mới build, chưa chạy trên thiết bị. Bạn tự build thư viện. |

Bản phát hành 0.3.0 có `libnalix` cho Linux x64, Linux ARM64, Windows x64 và macOS (ARM64 và x64). Còn `nxproto` chỉ có cho Linux và Windows. Trên macOS, hãy [chạy nó từ mã nguồn](./nxproto.md#2-lấy-nxproto).

## Chuẩn bị máy chủ

Các client bắt đầu bằng handshake của Nalix, nên máy chủ phải cho phép việc đó. Máy chủ dưới đây lắng nghe trên cả hai transport:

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

| Lời gọi | Cần cho |
| :--- | :--- |
| `UseSecureConnections()` | Handshake. Luôn bắt buộc. |
| `UseSessions()` | Nối lại phiên sau khi mất kết nối |
| `UseTimeSync()` | Đồng bộ thời gian |
| `MapWebSocket<T>()` | Trình duyệt và Node.js |

Để nối lại phiên, máy chủ cần Nalix 14.4.4 trở lên. Với bản cũ hơn, client sẽ chạy handshake đầy đủ.

## Tin cậy khóa của máy chủ

Handshake chỉ bảo vệ kết nối khi client biết mình đang nói chuyện với đúng máy chủ của bạn. Có hai cách để xác định điều đó:

- **Ghim khóa** (nên dùng). In `HandshakeHandlers.ServerPublicKey` (namespace `Nalix.Runtime.Handlers`) trên máy chủ sau `Build()`: 64 ký tự thập lục phân, chính là 32 byte mà client cần. Đây là khóa công khai, nên có thể phát hành kèm client.
- **Tin ở lần đầu** (mặc định). Client chấp nhận khóa đầu tiên nó thấy. Nó không phát hiện được kẻ tấn công đã đứng giữa ngay từ kết nối đầu tiên đó.

:::warning[Handshake không cho biết người dùng là ai]
Nó chứng minh danh tính của máy chủ và mã hóa kết nối. Sau đó bạn cần đăng nhập người dùng bằng gói tin của riêng mình.
:::

## Bước tiếp theo

1. [Sinh mã gói tin bằng NxProto](./nxproto.md)
2. Kết nối từ [TypeScript](./typescript.md), [Rust](./rust.md) hoặc [C](./c.md)

Muốn tìm hiểu sâu hơn, xem trong repository Nalix Native: [ánh xạ kiểu](https://github.com/ppn-systems/nalix-native/blob/main/docs/type-mapping.md), [giao thức](https://github.com/ppn-systems/nalix-native/blob/main/docs/protocol.md) và [khả năng tương thích](https://github.com/ppn-systems/nalix-native/blob/main/docs/compatibility.md).
