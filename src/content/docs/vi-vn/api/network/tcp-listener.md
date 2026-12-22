---
title: TCP Listener
description: Tham chiếu cho Nalix.Network.Listeners.Tcp.TcpListenerBase — worker accept SAEA, phân tích PROXY Protocol v1/v2, kiểm soát chấp nhận bằng ConnectionGuard và hàng đợi xử lý accept có giới hạn.
section: API Reference
package: Nalix.Network
---

**Namespace:** `Nalix.Network.Listeners.Tcp`  
**Assembly:** `Nalix.Network`

`TcpListenerBase` (`public abstract partial class TcpListenerBase : IListener`) là listener TCP cơ sở của `Nalix.Network` (và là lớp cơ sở của `WebSocketListenerBase`). Nó quản lý việc bind socket, các vòng accept `SocketAsyncEventArgs` đa worker, trích xuất IP thật qua PROXY Protocol v1/v2 (tùy chọn), kiểm soát chấp nhận bằng `ConnectionGuard`, một kênh xử lý accept có giới hạn, và đăng ký với `TimingWheel`.

## Nguồn mã

- `src/Nalix.Abstractions/Networking/IListener.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.Core.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.PublicMethods.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.Handle.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.ProcessChannel.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.ProxyProtocol.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.SocketConfig.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.Synchronization.cs`
- `src/Nalix.Network/Listeners/TcpListener/TcpListener.Metrics.cs`
- `src/Nalix.Network/Internal/Tcp/ConnectionProcessQueue.cs`
- `src/Nalix.Network/Internal/Protocol/ProxyHeaderReader.cs`
- `src/Nalix.Network/Options/NetworkSocketOptions.cs`
- `src/Nalix.Network/Options/ProxyProtocolOptions.cs`

## Pipeline accept và khởi tạo

```mermaid
flowchart TD
    Sock["Listening Socket (Port)"] --> Acc["SAEA Accept Worker (MaxParallel)"]
    Acc --> Proxy{"ProxyProtocolOptions.Enabled?"}
    Proxy -->|No| Guard["ConnectionGuard.TryAccept(remoteEndPoint)"]
    Proxy -->|Yes| ProxyGate["RequireTrustedProxy Check + Async PROXY v1/v2 Header Read"]
    ProxyGate -->|Valid Header| GuardReal["ConnectionGuard.TryAccept(realEndPoint)"]
    ProxyGate -->|Timeout / Invalid| Close["Close Socket"]
    Guard -->|Rejected| Close
    Guard -->|Accepted| Init["Create Connection (Events + TimingWheel)"]
    GuardReal -->|Accepted| Init
    GuardReal -->|Rejected| Close
    Init --> Enq["Bounded ProcessChannel.Writer.TryWrite"]
    Enq -->|Channel Full| Release["Disconnect (Releases Limiter Slot)"]
    Enq -->|Queued| Drain["ProcessChannel Consumer Worker"]
    Drain --> Reg["IConnectionHub.RegisterConnection"]
    Reg --> Proto["IProtocol.OnAccept(connection, ct)"]
```

## Hàm dựng và API công khai

```csharp
namespace Nalix.Network.Listeners.Tcp;

public abstract partial class TcpListenerBase : IListener
{
    protected TcpListenerBase(ushort port, IProtocol protocol, IConnectionHub hub, IConnectionGuard guard);
    protected TcpListenerBase(IProtocol protocol, IConnectionHub hub, IConnectionGuard guard);

    public int ProcessChannelCount { get; }
    public LMetrics Metrics { get; }
    protected internal IConnectionGuard Limiter { get; }

    public virtual void Activate(CancellationToken cancellationToken = default);
    public virtual void Deactivate(CancellationToken cancellationToken = default);

    public virtual string GenerateReport();
    public virtual void WriteReportData(Utf8JsonWriter writer);
    public void Dispose();
    protected virtual void Dispose(bool disposing);

    // Các thành viên của pipeline accept dành cho listener dẫn xuất
    protected void ProcessConnection(IConnection connection);
    protected void HandleConnectionClose(object? sender, IConnectionEventArgs args);
    protected internal static void SafeCloseSocket(Socket socket);
    protected Task AcceptConnectionsAsync(IWorkerContext ctx, CancellationToken cancellationToken);
    protected void DoAccept(IConnection connection);
    protected internal void DISPATCH_CONNECTION(IConnection connection);
    protected bool InitializeOptions(Socket socket);
    protected void HandleAccept(SocketAsyncEventArgs args);
    protected void OnSyncAcceptCompleted(object? sender, SocketAsyncEventArgs args);
    protected void AcceptNext(SocketAsyncEventArgs args, CancellationToken cancellationToken);
}
```

| Thành phần protected | Nguồn | Hành vi |
| :--- | :--- | :--- |
| `ProcessConnection(IConnection)` | `TcpListener.Handle.cs` | Đăng ký một kết nối đã khởi tạo đầy đủ vào hub rồi chuyển nó cho protocol; ngoại lệ do `IProtocol.OnAccept` ném ra sẽ được bắt, ghi log và kết nối bị đóng, nên vòng lặp của listener vẫn tiếp tục. |
| `HandleConnectionClose(object?, IConnectionEventArgs)` | `TcpListener.Handle.cs` | Trình xử lý `ConnectionClosed`; trả về ngay khi `args` hoặc `Connection` của nó là `null`. |
| `SafeCloseSocket(Socket)` | `TcpListener.Handle.cs` | Đóng một socket có thể đang ở trạng thái không xác định; ngoại lệ được ghi log ở mức `Debug` và không ném lại. |
| `AcceptConnectionsAsync(IWorkerContext, CancellationToken)` | `TcpListener.Handle.cs` | Vòng lặp worker accept; chuyển từng kết nối đã accept đi xử lý. Vòng lặp tạm dừng 10 ms khi process channel đầy, nhưng không dừng sau khi bộ giới hạn từ chối kết nối. |
| `DoAccept(IConnection)` | `TcpListener.Handle.cs` | Đăng ký kết nối vào hub, rồi gọi `IProtocol.OnAccept(connection, ct)`. Kết nối bị `OnAccept` đóng hoặc làm phát sinh ngoại lệ sẽ được hủy đăng ký. |
| `DISPATCH_CONNECTION(IConnection)` | `TcpListener.ProcessChannel.cs` | `protected internal`. Ghi một kết nối đã accept vào process channel có giới hạn bằng `TryWrite`. Nếu channel không khả dụng thì kết nối bị dispose; nếu channel đầy thì kết nối mới bị loại bỏ, số liệu từ chối do hàng đợi đầy được ghi nhận và kết nối bị ngắt. |
| `InitializeOptions(Socket)` | `TcpListener.SocketConfig.cs` | `protected`. Đặt `Blocking = true` và `NoDelay` theo `NetworkSocketOptions.NoDelay` trên socket đã accept; trả về `false` (thay vì ném ngoại lệ) khi socket đã bị hủy, reset hoặc dispose. Ném `ArgumentNullException` nếu socket là `null`. |
| `HandleAccept(SocketAsyncEventArgs)`, `OnSyncAcceptCompleted(...)`, `AcceptNext(...)` | `TcpListener.Synchronization.cs` | Xử lý hoàn tất accept SAEA và vòng lặp accept; `AcceptNext` tạm dừng 50 ms sau một ngoại lệ không mong đợi trước khi thử lại. |

## Số liệu (`TcpListenerBase.LMetrics`)

`TcpListenerBase.LMetrics` (`Nalix.Network.Listeners.Tcp`, `TcpListener.Metrics.cs`) là lớp lồng public sealed được lộ ra qua `TcpListenerBase.Metrics`. Nó theo dõi các bộ đếm vòng đời kết nối bằng các lần đọc atomic không khóa. Tất cả thành phần đều là thuộc tính `long` chỉ đọc:

| Thuộc tính | Ý nghĩa |
| :--- | :--- |
| `TotalAccepted` | Số kết nối đã chấp nhận. |
| `TotalErrors` | Số lỗi khi accept. |
| `TotalRejected` | Số kết nối bị từ chối, gồm cả từ chối do hàng đợi đầy và do limiter/guard. |
| `TotalProxyProtocolErrors` | Số lỗi handshake PROXY protocol. |
| `TotalQueueFullRejections` | Số lần từ chối do hàng đợi đầy. |
| `TotalLimiterRejections` | Số lần bị limiter/guard từ chối. |

## Các hệ thống con chính

### 1. Bind và tinh chỉnh socket (`TcpListener.SocketConfig.cs`)

- **Dual-stack IPv6 / IPv4 dự phòng**: Khi `NetworkSocketOptions.EnableDualStack` là `true` (mặc định), `TcpListenerBase` bind một socket `InterNetworkV6` với `DualMode = _config.DualMode` (`true`), và chuyển sang `InterNetwork` (IPv4) nếu hệ điều hành không hỗ trợ dual-stack IPv6.
- **Tùy chọn socket**: Cấu hình `ReuseAddress`, `ReusePort`, `TcpFastOpen`, `Backlog` (`512`), `NoDelay` (`true`), `SendBufferSize`/`ReceiveBufferSize` (`BufferSize = 65536`), và các probe TCP Keep-Alive đa nền tảng (`120` thời gian, `30` khoảng cách, `5` lần thử lại). `SO_REUSEPORT` chỉ được áp dụng trên Linux.

### 2. PROXY Protocol v1/v2 (`TcpListener.ProxyProtocol.cs`)

Khi `ProxyProtocolOptions.Enabled` là `true`:

- `ProxyProtocolOptions.RequireTrustedProxy` cũng phải là `true` (constructor kiểm tra các tùy chọn và ném `ArgumentException` nếu không), nên chỉ những peer vật lý khớp với `TrustedProxyOptions` mới được phép gửi header PROXY.
- Giới hạn số lần đọc header PROXY đang xử lý đồng thời ở `ProxyProtocolOptions.MaxPendingProxyConnections` (`1024`), với thời gian chờ `HeaderTimeoutMs` (`2000` ms). Header đã đủ byte nhưng không hợp lệ sẽ khiến socket bị đóng ngay.
- Phân tích header PROXY v1 hoặc v2 qua `ProxyProtocolParser`, lấy `EndPoint` client thật, truyền vào `ConnectionGuard.TryAccept`, và chèn các byte còn thừa vào `Connection` qua `InjectPreReadBytes`.

### 3. Kênh xử lý accept có giới hạn (`TcpListener.ProcessChannel.cs`)

- Các kết nối đã accept được ghi vào một `Channel.CreateBounded<IConnection>` có kích thước `NetworkSocketOptions.ProcessChannelCapacity` (`256`).
- Khi channel đầy, các socket mới accept bị đóng trước khi hỏi bộ giới hạn. Nếu `TryWrite` vẫn trả về `false`, kết nối bị ngắt, và việc này giải phóng slot của nó trong bộ giới hạn.
- Trong `Deactivate`, listener chờ tối đa `NetworkSocketOptions.ProcessChannelDrainTimeout` (`5000` ms) để các accept trong hàng đợi được xử lý nốt một cách nhẹ nhàng.
- Hỗ trợ ghim CPU tùy chọn cho luồng tiêu thụ dispatch qua `NetworkSocketOptions.DispatchProcessorAffinity` (mặc định `-1`).

## API liên quan

- [Datagram Listener](./datagram-listener.md)
- [WebSocket Binding](../hosting/websocket-binding.md)
- [Protocol](./protocol.md)
- [Network Socket Options](../options/network/network-socket-options.md)
- [Connection Guard](./connection/connection-guard.md)
