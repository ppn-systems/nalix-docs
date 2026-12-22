---
title: Giao thức khôi phục phiên
description: Khôi phục phiên cho phép kết nối lại với độ trễ thấp bằng cách bỏ qua handshake X25519 đầy đủ. Client có thể thiết lập lại một phiên bảo mật bằng các bí mật đối xứng đã thương lượng trước đó và một session token hợp lệ.
section: API Reference
package: Nalix.Codec / Nalix.Network
---

Khôi phục phiên cho phép kết nối lại với độ trễ thấp bằng cách bỏ qua handshake X25519 đầy đủ. Client có thể thiết lập lại một phiên bảo mật bằng các bí mật đối xứng đã thương lượng trước đó và một session token hợp lệ.

## Ánh xạ mã nguồn

- `src/Nalix.Codec/ProtocolFrames/Session/SessionResume.cs`
- `src/Nalix.Runtime/Handlers/SessionHandlers.cs`
- `src/Nalix.Runtime/Internal/Sessions/SecureSession.cs`
- `src/Nalix.Runtime/Internal/Sessions/SessionResumeProof.cs`
- `src/Nalix.Runtime/Sessions/SessionService.cs`
- `src/Nalix.Abstractions/Networking/Sessions/ISessionService.cs`
- `src/Nalix.Abstractions/Networking/Sessions/ISessionFactory.cs`
- `src/Nalix.Abstractions/Networking/Sessions/ISessionStore.cs`
- `src/Nalix.SDK/Transport/Extensions/ResumeExtensions.cs`

## 1. Thiết kế và lý do

Nalix dùng gói `SessionResume` với một máy trạng thái `Stage` để quản lý trạng thái phiên. Gói này hỗ trợ các giai đoạn `REQUEST` và `RESPONSE` để máy chủ có thể khôi phục hoặc từ chối phiên chỉ trong một lượt khứ hồi.

- **Khôi phục nguyên tử**: Máy chủ áp dụng snapshot phiên đã khôi phục và trả về một token phản hồi mới trong một lượt khứ hồi duy nhất.
- **Tái nhập không trạng thái**: Một phiên có thể được khôi phục ngay lập tức miễn là `SessionToken` 8 byte và `Secret` liên quan còn hợp lệ.
- **Xoay vòng token**: Máy chủ có thể trả về một `SessionToken` đã xoay vòng trong phản hồi thành công.

---

## 2. Handshake so với khôi phục phiên

```mermaid
sequenceDiagram
    participant C as Client (SDK)
    participant S as Server (Runtime)
    
    Note over C, S: Option A: Full Handshake (Standard)
    C->>S: SessionInit (PublicKey, Nonce)
    S->>C: SessionChallenge (PublicKey, Nonce, Proof)
    C->>S: SessionProof (Proof)
    S->>C: SessionEstablished (Proof, SessionToken)
    
    Note over C, S: Option B: Session Resume (Fast)
    C->>S: SessionResume [Stage=REQUEST, Token=T1]
    S->>C: SessionResume [Stage=RESPONSE, Token=T2, Reason=NONE] (encrypted)
```

---

## 3. Đặc tả giao thức

### Cấu trúc gói tin

`SessionResume` là một gói tín hiệu có kích thước cố định, mang theo giai đoạn, session token, proof và lý do kết quả cần thiết cho việc khôi phục.

---

## 4. Chi tiết triển khai

### Logic xử lý phía máy chủ (`SessionHandlers.HandleAsync`)

Khi một yêu cầu `SessionResume` (`0x0002`, `SESSION_SIGNAL`) đến `SessionHandlers.HandleAsync`:

0. Kết nối datagram bị bỏ qua: điều khiển phiên chỉ chạy trên kết nối dạng luồng. Thiếu `ISessionService` được trả lời bằng `SERVICE_UNAVAILABLE`, còn yêu cầu trên kết nối đã thiết lập handshake được trả lời bằng `STATE_VIOLATION`.
1. Gói tin đến được kiểm tra để đảm bảo các trường `Stage` (`SessionResumeStage.REQUEST`), `SessionToken` và `Proof` đúng cấu trúc.
2. Máy chủ gọi `ISessionService.ConsumeAsync(packet.SessionToken, entry => ...)` để xác thực và tiêu thụ `SessionEntry` đã lưu một cách nguyên tử.
3. Bên trong predicate, nó xác minh `Proof` theo thời gian hằng số bằng `HmacKeccak256.Compute` trên bộ đệm 16 byte `SessionToken (8B LE) || TimeWindow (8B LE, UnixSeconds / 30)` qua các cửa sổ thời gian `[t - 1, t, t + 1]` (các bucket 30 giây). Snapshot không có secret hoặc bộ mã hóa bị từ chối. Proof bị từ chối không tiêu thụ token.
4. Nếu xác thực thành công, runtime khôi phục `Secret`, `Algorithm`, `Level` của kết nối và trạng thái đã lưu, đánh dấu trạng thái handshake là đã thiết lập, và khôi phục trạng thái sequence của transport (`SendSequence.Reset(...)` và bộ đếm nhận với cửa sổ sắp xếp lại 32 ô được đánh dấu lại là đã thấy), nhờ đó các khung được ghi lại trước lúc resume không thể bị phát lại. Nếu kết nối ban đầu vẫn còn mở trong hub, phiên được tiếp quản từ kết nối đó: `Level`, `UserId` và attribute hiện tại của nó thay cho các giá trị đã lưu, số sequence cao hơn giữa giá trị đã lưu và giá trị trực tiếp được dùng, và kết nối ban đầu bị đóng. Nếu nó đóng trong lúc tiếp quản, yêu cầu thất bại với `SESSION_EXPIRED`.
5. Runtime lưu kết nối đang hoạt động dưới `ConnectionId` mới (`newToken`) qua `ISessionService.SaveSessionAsync(connection)`, tính proof phản hồi của máy chủ (`HmacKeccak256` trên `"nalix.resume.response" || newToken (8B LE) || TimeWindow (8B LE)`; nhãn này tách nó khỏi proof của yêu cầu), và gửi `SessionResume` (`Stage = RESPONSE`, `SessionToken = newToken`, `Reason = ProtocolReason.NONE`, `Proof = responseProof`). Phản hồi này được mã hóa bằng khóa phiên đã khôi phục. Lỗi của store không ngăn việc gửi phản hồi.
6. Nếu xác thực, tra cứu token hoặc xác minh proof thất bại (`MALFORMED_PACKET`, `SESSION_EXPIRED`, ...), máy chủ gửi `SessionResume` (`Stage = RESPONSE`, `SessionToken = 0`) dưới dạng văn bản thuần với `ProtocolReason` tương ứng với lỗi, chờ `50` ms rồi đóng kết nối.

---

## 5. Bảo mật và vận hành

- **Bảo mật token**: Token không thay thế được bí mật đối xứng, nhưng cần được coi là dữ liệu nhạy cảm vì nó định danh một phiên đang hoạt động.
- **Chính sách xoay vòng**: Client phải cập nhật `session.State.SessionToken` cục bộ ngay khi nhận được `RESPONSE` thành công. SDK đã làm việc này trong `src/Nalix.SDK/Transport/Extensions/ResumeExtensions.cs`.
- **Vô hiệu hóa**: Phiên bị vô hiệu hóa khi client ngắt kết nối tường minh hoặc sau khi TTL (Time-To-Live) của session store đã cấu hình hết hạn.

---

## Tài liệu liên quan

- [Giao thức Handshake (X25519)](./handshake.md)
- [Contract phiên](../abstractions/session-contracts.md)
- [Định danh Snowflake](../framework/snowflake.md)
- [Tiện ích resume của SDK](../sdk/resume-extensions.md)
