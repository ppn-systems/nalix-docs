---
title: Handshake Extensions
description: Tham chiếu cho HandshakeExtensions.HandshakeAsync trong Nalix.SDK.Transport.Extensions — trao đổi khóa X25519 ECDH có xác thực, xác minh định danh X25519 kiểu TOFU/ghim khóa, và tự động giải bài toán Proof-of-Work.
section: API Reference
package: Nalix.SDK
---

**Namespace:** `Nalix.SDK.Transport.Extensions`  
**Assembly:** `Nalix.SDK`

`HandshakeExtensions.HandshakeAsync` thực hiện handshake mật mã phía client trên bất kỳ `ITransportSession` nào ([TcpSession](./tcp-session.md), [DatagramSession](./datagram-session.md) hoặc [WebSocketSession](./websocket-session.md)). Nó dẫn xuất khóa đối xứng 32 byte (`session.State.Secret`), bật mã hóa khung (`session.State.EncryptionEnabled = true`), lấy `session.State.SessionToken` 8 byte, và báo `TransportSession.NotifyReady()`.

## Ánh xạ mã nguồn

- `src/Nalix.SDK/Transport/Extensions/HandshakeExtensions.cs`
- `src/Nalix.SDK/Transport/Internal/ClientHandshake.cs`
- `src/Nalix.SDK/Options/TransportOptions.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionInit.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionChallenge.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionProof.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionEstablished.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionTofu.cs`
- `src/Nalix.Codec/ProtocolFrames/Security/ProofOfWorkChallenge.cs`
- `src/Nalix.Codec/ProtocolFrames/Security/ProofOfWorkProof.cs`

## Chữ ký công khai

```csharp
namespace Nalix.SDK.Transport.Extensions;

public static class HandshakeExtensions
{
    public static ValueTask HandshakeAsync(
        this ITransportSession session,
        CancellationToken ct = default);
}
```

## Máy trạng thái handshake nhiều giai đoạn

```mermaid
sequenceDiagram
    participant C as Client (ITransportSession)
    participant S as Server (HandshakeHandlers)

    Note over C: Generate ephemeral X25519 key pair (privC, pubC) and nonceC
    C->>S: SessionInit (OpCode = 0, PublicKey = pubC [32B], Nonce = nonceC [32B])

    alt Server Under Attack (Proof-of-Work Required)
        S-->>C: Control(ERROR, Reason = POW_REQUIRED)
        C->>S: Control(POW_REQUEST)
        S-->>C: ProofOfWorkChallenge (Challenge, Difficulty)
        Note over C: ProofOfWorkSolver.SolveChallenge
        C->>S: ProofOfWorkProof (Solution)
        C->>S: Retry SessionInit (pubC, nonceC)
    end

    S-->>C: SessionChallenge (OpCode = 6, PublicKey = pubS [32B], Nonce = nonceS [32B], Proof = serverProof [32B])

    opt Trust-On-First-Use (ServerPublicKey empty && AllowTofu == true)
        C->>S: Control(PUBLIC_KEY_REQUEST)
        S-->>C: SessionTofu (OpCode = 5, 32B Static X25519 ServerPublicKey)
    end

    Note over C: 1. sharedSecretEE = X25519.Agreement(privC, pubS)<br/>2. sharedSecretSE = X25519.Agreement(privC, pinnedServerStaticPub)<br/>3. masterSecret = HandshakeX25519.ComputeMasterSecret(EE, SE)<br/>4. Verify serverProof == ComputeServerProof(masterSecret, transcriptHash)<br/>5. Derive sessionKey = DeriveSessionKey(masterSecret, nonceC, nonceS, transcriptHash)
    C->>S: SessionProof (OpCode = 3, Proof = ComputeClientProof(masterSecret, transcriptHash))
    S-->>C: SessionEstablished (OpCode = 7, Proof = serverFinishProof, SessionToken)
    Note over C: Verify serverFinishProof -> State.Secret = sessionKey<br/>State.EncryptionEnabled = true, State.SessionToken = token<br/>Store the TOFU key in Options.ServerPublicKey (and persist it if PersistTofuKey)<br/>Zeroize secrets + NotifyReady()
```

## Chế độ bảo mật & cơ chế bảo vệ

### 1. Định danh ghim khóa so với Trust-On-First-Use (TOFU)

| Cấu hình | Hành vi |
| :--- | :--- |
| **Đã cung cấp `Options.ServerPublicKey` (`string?` dạng hex)** | Phân tích khóa công khai X25519 tĩnh 32 byte đã ghim của server (`Bytes32.Parse`) và thực hiện ECDH kép (`sharedSecretEE` + `sharedSecretSE`) mà không gửi `PUBLIC_KEY_REQUEST`. |
| **`ServerPublicKey` null/rỗng và `Options.AllowTofu == true` (mặc định)** | Sau `SessionChallenge`, gửi `Control(ControlType.PUBLIC_KEY_REQUEST)` và chờ `SessionTofu` (`OpCode = 5`). Khi `SessionEstablished` đã được xác minh, nó lưu khóa hex vào `Options.ServerPublicKey` và, khi `Options.PersistTofuKey == true`, ghi bền khóa qua `Options.TofuKeyPersister` nếu có đặt, nếu không thì qua `ConfigurationManager.Instance.UpdateValue<TransportOptions>` + `Flush()`. Một handshake thất bại không ghim khóa nào. |
| **`ServerPublicKey` null/rỗng và `Options.AllowTofu == false`** | Ném `NetworkException` trước khi gửi bất kỳ gói tin nào. |

### 2. Tự động giải Proof-of-Work (`POW_REQUIRED`)

Khi `ConnectionGuard` yêu cầu Proof-of-Work phía server, server trả lời `SessionInit` bằng `Control(ControlType.ERROR, ProtocolReason.POW_REQUIRED)`. `HandshakeAsync` xử lý việc này một cách trong suốt:
1. Gửi `Control(ControlType.POW_REQUEST)` và chờ `ProofOfWorkChallenge`.
2. Giải bài toán Keccak-256 với các bit 0 đứng đầu (`ProofOfWorkSolver.SolveChallenge(nonce, difficulty, timestampTicks, ct)`). Việc tìm kiếm bị giới hạn bởi cùng token liên kết với handshake, nên `Options.ConnectTimeoutMillis` cũng giới hạn việc giải; một lần giải hết thời gian sẽ ném `TimeoutException`, còn việc hủy `ct` sẽ ném `OperationCanceledException`. Việc tìm kiếm chạy ngay trên luồng đang tiếp tục handshake, không phải một luồng riêng.
3. Gửi `ProofOfWorkProof` và tự động gửi lại `SessionInit`.

### 3. Xóa khóa tạm thời & hoàn tác

- `HandshakeAsync` đưa `TransportSession` vào trạng thái đang thương lượng trong khi chạy (tạm dừng ping keepalive nền) và xóa khóa riêng X25519 tạm thời, các bí mật ECDH trung gian cùng bản sao khóa phiên của nó khi kết thúc, dù thành công hay thất bại.
- Mỗi bước handshake dùng `session.Options.ConnectTimeoutMillis` (`0` = không giới hạn) và ném `TimeoutException` khi hết thời gian.
- `HandshakeAsync` gọi `session.ResetSequenceCounters()` cùng lúc cài khóa mới, sau khi bằng chứng của server đã được xác minh. Một handshake thất bại trước thời điểm đó vẫn giữ trạng thái phiên cũ để có thể resume; một handshake thất bại sau đó sẽ xóa `State.Secret`, tắt mã hóa và khôi phục `Options.Algorithm` trước đó.
- `HandshakeAsync` báo tiến trình qua `DiagnosticsEvents.Handshake.*` (`Started`, `ProofOfWorkRequested`, `TofuTrusted`, `TofuPersisted`, `TofuNotPersisted`, `ProofInvalid`, `Completed`, `Failed`).

## Ví dụ sử dụng

```csharp
using System;
using Nalix.SDK.Options;
using Nalix.SDK.Transport;
using Nalix.SDK.Transport.Extensions;

TransportOptions options = new()
{
    Address = "127.0.0.1",
    Port = 57206,
    // Tùy chọn: ghim khóa công khai X25519 tĩnh 32 byte của server dạng hex (tắt TOFU)
    ServerPublicKey = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
    AllowTofu = false
};

using TcpSession session = new(options);
await session.ConnectAsync();
await session.HandshakeAsync();

Console.WriteLine($"Encrypted: {session.State.EncryptionEnabled}, Token: 0x{session.State.SessionToken:X16}");
```

## API liên quan

- [Resume Extensions](./resume-extensions.md)
- [Cipher Extensions](./cipher-extensions.md)
- [Transport Session](./transport-session.md)
- [Handshake Protocol (Server)](../security/handshake.md)
- [Transport Options](../options/sdk/transport-options.md)
