---
title: NxProto
description: NxProto đọc contract gói tin C# của ứng dụng Nalix và sinh ra cùng những gói tin đó cho C, Rust và TypeScript, nên client ngoài .NET không cần tự viết phần tuần tự hóa.
section: Guides
---

**NxProto** đọc các gói tin bạn đã khai báo bằng C# và ghi ra cùng những gói tin đó cho C, Rust và TypeScript. Bạn chỉ giữ một định nghĩa duy nhất, và không client nào phải tự viết phần tuần tự hóa.

## 1. Khai báo gói tin bằng C#

Đặt các gói tin trong một class library mà máy chủ tham chiếu. Project này cần `Nalix.Abstractions` và `Nalix.Codec`:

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

Các trang về client còn dùng `ChatMessage`, `HistoryQuery` và `HistoryItem`. Project đầy đủ là [examples/contracts](https://github.com/ppn-systems/nalix-native/tree/main/examples/contracts) trong repository Nalix Native.

- NxProto lấy mọi lớp có `[Packet]` mà không phải abstract hay generic.
- Opcode đến `0x00FF` thuộc về Nalix. Hãy dùng các số lớn hơn.
- Chú thích `<summary>` được chép vào mã sinh ra.
- Gói tin triển khai `IPacketStreamable` có thể gửi thành luồng. Hãy đặt `[SerializeOrder]` cho cả `IsEndOfStream` của nó.

Trên máy chủ, xử lý chúng như mọi gói tin khác:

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

## 2. Lấy NxProto

Tải `nxproto` cho Linux x64, Linux ARM64 hoặc Windows x64 từ [các bản phát hành](https://github.com/ppn-systems/nalix-native/releases). Đây là một chương trình duy nhất, không cần cài đặt. Máy cần có .NET 10 SDK, vì NxProto hỏi SDK cách biên dịch project của bạn.

Trên macOS, hãy chạy từ mã nguồn. Dùng `dotnet run --project nxproto/src/NxProto --` thay cho `nxproto` ở các lệnh bên dưới:

```bash
git clone --branch v0.3.0 https://github.com/ppn-systems/nalix-native.git
cd nalix-native
```

## 3. Sinh mã

Restore project một lần, rồi nêu các ngôn ngữ bạn muốn và nơi đặt tệp:

```bash
dotnet restore Chat.Contracts/Chat.Contracts.csproj
nxproto Chat.Contracts/Chat.Contracts.csproj --ts web/generated --rust game/generated --c device/generated
```

| Ngôn ngữ | Tệp |
| :--- | :--- |
| TypeScript | `packets.ts` trong `src`, `packets.test.ts` trong `tests` |
| Rust | `packets.rs`, `packets_client.rs` và `packets_tests.rs` trong `src` |
| C | `packets.h` và `packets_client.h` trong `include`, `packets.c` và `packets_client.c` trong `src`, `packets_test.c` trong `tests` |

Các tệp `packets_client` nối gói tin với client Rust và C. Các tệp test kiểm tra rằng mọi gói tin ghi ra rồi đọc lại vẫn nguyên vẹn.

Đừng sửa các tệp được sinh ra. Hãy chạy lại NxProto khi contract thay đổi, và cập nhật máy chủ cùng lúc với client.

NxProto cũng đọc được assembly: truyền vào một tệp `.dll` từ kết quả của `dotnet publish`, nơi có sẵn các thư viện phụ thuộc bên cạnh.

:::note[Trong script build]
NxProto thoát với mã `0` khi thành công, `1` khi sinh mã thất bại và `2` khi tham số sai. Nó báo mọi lỗi trong contract cùng một lúc, và khi đó không ghi tệp nào.
:::

## Tên gọi trong từng ngôn ngữ

| C# | TypeScript | Rust | C |
| :--- | :--- | :--- | :--- |
| `new ChatMessage { Text = … }` | `new ChatMessage({ text })` | `ChatMessage { text, ..Default::default() }` | `chat_message_init(&chat)` |
| `SentAt` | `sentAt` | `sent_at` | `sent_at` |
| `LoginStatus.WrongPassword` | `LoginStatus.WrongPassword` | `LoginStatus::WRONG_PASSWORD` | `LOGIN_STATUS_WRONG_PASSWORD` |

## Các kiểu thường dùng

| C# | TypeScript | Rust | C |
| :--- | :--- | :--- | :--- |
| `int` | `number` | `i32` | `int32_t` |
| `long` | `bigint` | `i64` | `int64_t` |
| `string` | `string` | `String` | `Text` |
| `byte[]` | `Uint8Array` | `Vec<u8>` | `ByteArray` |
| `DateTime` | `Date` | `DateTime` | `DateTime` |
| `Guid` | `string` | `Guid` | `Guid` |
| `List<T>`, `T[]` | `T[]` | `Vec<T>` | `Int32Array`, `TextArray`, … |
| `T?` của kiểu giá trị | `T \| null` | `Option<T>` | `OptionalInt32`, … |

- Hãy gửi giá trị `DateTime` theo giờ UTC. Các client đọc mọi loại đều như UTC.
- TypeScript và Rust đọc chuỗi hoặc collection null thành rỗng.
- NxProto dừng lại khi gặp kiểu không hỗ trợ và nêu tên thành viên đó.

Toàn bộ các kiểu có trong [ánh xạ kiểu](https://github.com/ppn-systems/nalix-native/blob/main/docs/type-mapping.md). Về các byte trên đường truyền, xem [Đặc tả nhị phân](../../concepts/internals/binary-spec.md).

## Bước tiếp theo

- [Client TypeScript](./typescript.md)
- [Client Rust](./rust.md)
- [Thư viện C](./c.md)
