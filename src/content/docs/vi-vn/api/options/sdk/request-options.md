---
title: Request Options và RequestOutcome
description: Tham chiếu cho RequestOptions, RequestOutcome<T>, RequestOutcomeKind và RequestRejectedException trong Nalix.SDK.Options — timeout, retry, ghi đè mã hóa cho từng yêu cầu, việc máy chủ từ chối, cùng các kết quả không ném ngoại lệ.
section: API Reference
package: Nalix.SDK
---

**Không gian tên:** `Nalix.SDK.Options`  
**Assembly:** `Nalix.SDK`

`RequestOptions` (`public sealed record RequestOptions`) cấu hình timeout, retry, thời hạn tổng, độ trễ retry, cách xử lý khi máy chủ từ chối và hành vi mã hóa khung cho từng lệnh gọi `RequestAsync<TResponse>`, `TryRequestAsync<TResponse>`, `StreamAsync`, `RequestWithStreamAsync` và `CreateRpcClient<T>`. `RequestOutcome<T>` (`public readonly struct RequestOutcome<T>`) và `RequestOutcomeKind` biểu diễn kết quả không ném ngoại lệ được trả về bởi `TryRequestAsync<TResponse>`. `RequestRejectedException` báo một yêu cầu mà máy chủ đã trả lời bằng chỉ thị `FAIL`.

## Ánh xạ mã nguồn

- `src/Nalix.SDK/Options/RequestOptions.cs`
- `src/Nalix.SDK/Options/RequestOutcome.cs`
- `src/Nalix.SDK/Options/RequestRejectedException.cs`
- `src/Nalix.SDK/Transport/Extensions/RequestExtensions.cs`
- `src/Nalix.SDK/Options/TransportOptions.cs`

## 1. Tham chiếu `RequestOptions`

```csharp
namespace Nalix.SDK.Options;

public sealed record RequestOptions
{
    public const int DefaultTimeoutMs = 5_000;
    public static RequestOptions Default { get; } = new();

    public int TimeoutMs { get; init; } = DefaultTimeoutMs;
    public int RetryCount { get; init; }
    public int DeadlineMs { get; init; }
    public int RetryDelayMs { get; init; }
    public bool? Encrypt { get; init; }
    public bool FailOnDirective { get; init; }
    public bool RetryOnRejection { get; init; }
    public int MaxRetryAfterMs { get; init; } = 30_000;

    public void Validate();

    public RequestOptions WithTimeout(int ms);
    public RequestOptions WithRetry(int count);
    public RequestOptions WithDeadline(int ms);
    public RequestOptions WithRetryDelay(int ms);
    public RequestOptions WithFailOnDirective(bool enabled = true);
    public RequestOptions WithRetryOnRejection(bool enabled = true);
    public RequestOptions WithEncrypt(bool? encrypt = true);
}
```

### Thuộc tính và giá trị mặc định

| Thuộc tính | Kiểu | Mặc định | Kiểm tra hợp lệ | Tác động khi chạy |
| :--- | :--- | ---: | :--- | :--- |
| `TimeoutMs` | `int` | `5_000` (`5s`) | `>= 0` (`ArgumentOutOfRangeException`) | Số mili giây tối đa của mỗi lần thử, gồm cả việc gửi và chờ phản hồi (`0` chờ vô thời hạn). |
| `RetryCount` | `int` | `0` | `>= 0` (`ArgumentOutOfRangeException`) | Số lần thử bổ sung sau một `TimeoutException`, hoặc sau một lần bị từ chối có thể retry khi `RetryOnRejection` được bật (`0` = một lần thử duy nhất; tổng ngân sách tối đa là `TimeoutMs * (RetryCount + 1)` cộng các độ trễ retry). |
| `DeadlineMs` | `int` | `0` (không có) | `>= 0` (`ArgumentOutOfRangeException`) | Tổng ngân sách tính bằng mili giây cho toàn bộ lệnh gọi: chờ kết nối lại, mọi lần thử và mọi độ trễ retry. Mỗi lần thử chờ tối đa `min(TimeoutMs, time left)`; không có lần thử nào bắt đầu khi ngân sách đã hết. |
| `RetryDelayMs` | `int` | `0` (ngay lập tức) | `>= 0` (`ArgumentOutOfRangeException`) | Độ trễ cơ sở tính bằng mili giây trước một lần retry. Tăng gấp đôi sau mỗi lần retry tiếp theo với jitter ±20% và không bao giờ vượt quá `DeadlineMs`. |
| `Encrypt` | `bool?` | `null` | — | `true` luôn mã hóa (yêu cầu bắt tay đã hoàn tất); `false` không bao giờ mã hóa (ví dụ khi transport được bọc trong TLS); `null` theo `TransportOptions.EncryptRequestsByDefault` (khi giá trị đó là `true` thì yêu cầu theo trạng thái mã hóa của phiên, nếu không thì không được mã hóa). Áp dụng cho mọi `ITransportSession` (`TcpSession`, `DatagramSession` hoặc `WebSocketSession`); `DatagramSession` bỏ qua tùy chọn này vì mọi datagram đều đã được niêm phong. |
| `FailOnDirective` | `bool` | `false` | — | `true` làm lệnh gọi thất bại ngay với `RequestRejectedException` khi máy chủ gửi chỉ thị `FAIL` cho yêu cầu này (khớp theo `SequenceId`, và theo opcode khi chỉ thị có nêu). `false` bỏ qua chỉ thị, nên lần thử sẽ chờ hết `TimeoutMs`. |
| `RetryOnRejection` | `bool` | `false` | — | `true` cũng bật hành vi của `FailOnDirective`. Một lần từ chối khuyên `RETRY` sẽ dùng một trong số `RetryCount` lần retry: lệnh gọi chờ theo retry-after của máy chủ (ít nhất bằng độ trễ `RetryDelayMs`, nhiều nhất `MaxRetryAfterMs`, không bao giờ vượt quá `DeadlineMs`) rồi gửi lại. Mọi lần từ chối khác được ném ra ngay. |
| `MaxRetryAfterMs` | `int` | `30_000` (`30s`) | `>= 0` (`ArgumentOutOfRangeException`) | Giới hạn trên tính bằng mili giây cho thời gian retry-after do máy chủ đưa ra mà client chấp nhận chờ. Đặt giá trị bằng object initializer hoặc biểu thức `with`. |

:::warning[Tính idempotent và Retry]
Cấu hình `RetryCount > 0` chỉ an toàn cho các yêu cầu **idempotent** (được đánh dấu bằng `[PacketIdempotent]`). Việc client hết thời gian chờ không chứng minh được rằng server chưa nhận hoặc chưa thực thi lần thử trước đó. Điều này cũng đúng với `RetryOnRejection`: chỉ thị `FAIL` cũng có thể báo một ngoại lệ do handler ném ra.
:::

:::note[Ngữ nghĩa retry]
Chỉ `TimeoutException`, hoặc một lần từ chối khuyên `RETRY` khi `RetryOnRejection` được bật, mới kích hoạt retry; kết nối bị rớt hoặc lỗi gửi được ném ra ngay. Khi phiên chưa kết nối nhưng `AutoReconnectEnabled` được bật (hoặc một lần kết nối lại đang chạy), yêu cầu trước tiên chờ `ReconnectSupervisor` sẵn sàng trong phần ngân sách còn lại của lần thử (nếu không sẽ ném `NetworkException`).
:::

## 2. Tham chiếu `RequestOutcome<T>` và `RequestOutcomeKind`

```csharp
namespace Nalix.SDK.Options;

public enum RequestOutcomeKind
{
    Ok,
    NotConnected,
    TimedOut,
    Failed,
    Rejected
}

public readonly struct RequestOutcome<T>
{
    public RequestOutcomeKind Kind { get; }
    public T? Value { get; }
    public Exception? Error { get; }

    public static RequestOutcome<T> Ok(T value);
    public static RequestOutcome<T> Fail(RequestOutcomeKind kind, Exception error);
}
```

| `RequestOutcomeKind` | `Value` | `Error` | Điều kiện kích hoạt trong `TryRequestAsync<T>` |
| :--- | :--- | :--- | :--- |
| `Ok` | Instance phản hồi `T` | `null` | Gói tin `TResponse` tương ứng đã đến và vượt qua `predicate` tùy chọn (nếu có). |
| `NotConnected` | `default` | `NetworkException` | Phiên chưa kết nối trước lần gửi đầu tiên, và không có lần kết nối lại nào hoàn tất kịp thời. |
| `TimedOut` | `default` | `TimeoutException` | Tất cả `RetryCount + 1` lần thử đều hết thời gian chờ mà không có phản hồi khớp, hoặc `DeadlineMs` đã hết. |
| `Failed` | `default` | `NetworkException` hoặc một ngoại lệ không nghiêm trọng khác | Kết nối bị rớt trong lúc yêu cầu đang chạy, hoặc việc gửi hay khớp phản hồi thất bại (ví dụ `CipherException`, khung quá lớn, hoặc `predicate` ném ngoại lệ). |
| `Rejected` | `default` | `RequestRejectedException` | Máy chủ đã gửi chỉ thị `FAIL` cho yêu cầu. Chỉ được báo khi `FailOnDirective` hoặc `RetryOnRejection` được bật. |

## 3. Tham chiếu `RequestRejectedException`

`RequestAsync<TResponse>` ném `RequestRejectedException` khi máy chủ trả lời bằng chỉ thị `FAIL` thay vì một phản hồi, ví dụ vì yêu cầu bị giới hạn tốc độ hoặc client thiếu quyền. Ngoại lệ này chỉ xuất hiện khi `FailOnDirective` hoặc `RetryOnRejection` được bật; `TryRequestAsync<TResponse>` trả nó về trong `Error` của kết quả `Rejected`. Các tiện ích truyền luồng (`StreamAsync`, `RequestWithStreamAsync`) không xử lý chỉ thị `FAIL`.

```csharp
namespace Nalix.SDK.Options;

public sealed class RequestRejectedException : Exception
{
    public RequestRejectedException(
        ProtocolReason reason, ProtocolAdvice action, ushort opCode, ushort sequenceId,
        TimeSpan? retryAfter = null, ushort credit = 0);

    public ProtocolReason Reason { get; }
    public ProtocolAdvice Action { get; }
    public ushort OpCode { get; }
    public ushort SequenceId { get; }
    public TimeSpan? RetryAfter { get; }
    public ushort Credit { get; }
    public bool IsRetryable { get; }
}
```

| Thuộc tính | Ý nghĩa |
| :--- | :--- |
| `Reason` | Vì sao máy chủ từ chối yêu cầu (ví dụ `RATE_LIMITED` hoặc `UNAUTHORIZED`). |
| `Action` | Điều máy chủ khuyên client nên làm. |
| `OpCode` | Opcode của yêu cầu bị từ chối; `0` khi máy chủ không nêu. |
| `SequenceId` | Sequence id của yêu cầu bị từ chối. |
| `RetryAfter` | Thời gian máy chủ yêu cầu client chờ, hoặc `null` khi máy chủ không nêu. |
| `Credit` | Số credit còn lại do middleware giới hạn tốc độ báo; `0` khi không được báo. |
| `IsRetryable` | `true` khi `Action` là `ProtocolAdvice.RETRY`. |

```csharp
using System;
using Nalix.SDK.Options;
using Nalix.SDK.Transport.Extensions;

try
{
    PingReplyPacket reply = await session.RequestAsync<PingReplyPacket>(
        new PingRequestPacket(),
        RequestOptions.Default.WithFailOnDirective());
}
catch (RequestRejectedException ex)
{
    Console.WriteLine($"Rejected: {ex.Reason}, retry after {ex.RetryAfter}");
}

// Chỉ dành cho yêu cầu idempotent: chờ theo retry-after của máy chủ rồi gửi lại
PingReplyPacket retried = await session.RequestAsync<PingReplyPacket>(
    new PingRequestPacket(),
    RequestOptions.Default.WithRetry(3).WithRetryDelay(200).WithRetryOnRejection());
```

## Ví dụ sử dụng

```csharp
using System;
using Nalix.SDK.Options;
using Nalix.SDK.Transport.Extensions;

RequestOptions options = RequestOptions.Default
    .WithTimeout(3_000)
    .WithRetry(2)
    .WithRetryDelay(200)
    .WithDeadline(10_000)
    .WithEncrypt();

RequestOutcome<PingReplyPacket> result = await session.TryRequestAsync<PingReplyPacket>(
    new PingRequestPacket(),
    options);

if (result.Kind == RequestOutcomeKind.Ok)
{
    Console.WriteLine($"Reply received: {result.Value}");
}
else
{
    Console.WriteLine($"Failed ({result.Kind}): {result.Error?.Message}");
}
```

## API liên quan

- [Session Extensions (RequestAsync, TryRequestAsync)](../../sdk/tcp-session-extensions.md)
- [Tùy chọn Transport](./transport-options.md)
- [Tùy chọn WebSocket Transport](./websocket-transport-options.md)
