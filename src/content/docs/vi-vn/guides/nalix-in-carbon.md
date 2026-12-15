---
title: Nalix trong Carbon
description: Cách Carbon, một MMORPG 2.5D mã nguồn mở, dùng Nalix trong thực tế - hosting, hợp đồng gói tin và handler, transport TCP cùng UDP, và client SDK.
section: Guides
---

[Carbon](https://github.com/ppn-systems/carbon) là một game nhập vai nhiều người chơi 2.5D mã nguồn mở xây dựng trên Nalix. Đây là dự án thực tế lớn nhất dùng framework này, nên là nơi tốt để thấy các phần trong tài liệu khớp với nhau ra sao. Trang này đi theo một hành động của người chơi, một bước di chuyển, từ client tới máy chủ và ngược lại, và liên kết mỗi chặng tới trang tài liệu tương ứng.

:::note[Phạm vi]
Trang này nói về cách Carbon dùng Nalix, không phải về trò chơi. Về lối chơi, hãy đọc [README của Carbon](https://github.com/ppn-systems/carbon#readme). Mọi nội dung bên dưới lấy từ mã nguồn Carbon (`ARCHITECTURE.md`, `server/` và `desktop/`); mã có thể thay đổi, nên hãy xem kho mã để biết chi tiết hiện tại.
:::

## Hình dạng của hệ thống

Carbon giữ các kiểu truyền trên đường dây trong một tầng dùng chung và để máy chủ lẫn client desktop cùng phụ thuộc vào đó, không bao giờ phụ thuộc lẫn nhau.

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

| Thành phần Carbon | Gói Nalix sử dụng | Vai trò |
| :--- | :--- | :--- |
| `contracts/` | `Nalix.Codec`, `Nalix.Abstractions` | Các lớp gói tin và dải opcode dùng chung cho cả hai phía |
| `server/Carbon.Host` | `Nalix.Hosting`, `Nalix.Network`, `Nalix.Runtime` | Dựng `NetworkApplication`, gắn các transport, chạy tick của thế giới |
| `server/Carbon.Handlers` | `Nalix.Runtime` | Các handler gói tin không giữ trạng thái, chuyển việc cho các dịch vụ game |
| `desktop/Carbon.Desktop.Networking` | `Nalix.SDK` | Phiên TCP và UDP, resume, đồng bộ thời gian |

## 1. Định nghĩa gói tin một lần

Gói tin là một lớp thông thường trong tầng `contracts/` dùng chung. Gói đầu vào di chuyển mà client gửi liên tục mỗi tick có dạng như sau (đã rút gọn):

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

`[SerializeOrder]` cố định thứ tự trường trên đường dây, và `[GenerateFormatter]` để source generator sinh formatter lúc build, nên đường xử lý nóng không dùng reflection. Carbon chia opcode thành các dải theo từng mảng (danh tính, bản đồ, thực thể, vật phẩm, xã hội), giúp một giao thức lớn vẫn dễ đọc.

Xem thêm: [Packet contracts](../api/abstractions/packet-contracts.md), [Serialization basics](../api/codec/serialization/serialization-basics.md), [How packets work](../concepts/how-packets-work.md).

## 2. Dựng host và gắn các transport

`Carbon.Host` dựng một `NetworkApplication`. Nó bật các tính năng có sẵn cần dùng, đăng ký handler, rồi gắn ba listener dùng chung một giao thức:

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
// Khi bật WebSocket, binding MapWebSocket<DefaultProtocol>() tùy chọn được thêm vào.
```

Máy chủ nạp các giá trị mặc định đã tinh chỉnh vào cấu hình Nalix ở lần chạy đầu: cổng TCP, cổng WebSocket, giới hạn phiên datagram và mức trần gói tin mỗi giây cho mỗi kết nối trong `ConnectionGuardOptions`. Người chơi không thấy các giá trị này, nhưng chúng giúp một client hoạt động sai không ảnh hưởng tới những người còn lại.

Xem thêm: [Network application](../api/hosting/network-application.md), [TCP listener](../api/network/tcp-listener.md), [Datagram listener](../api/network/datagram-listener.md), [Network socket options](../api/options/network/network-socket-options.md).

## 3. Xử lý gói tin và giữ handler mỏng

Handler là các lớp đánh dấu `[PacketHandler]`. Mỗi phương thức khai báo opcode, quyền cần có và, khi cần, cách gói tin được chuyển đi:

```csharp
[PacketOpcode(EntityOpCode.MoveInput)]
[PacketPermission(PermissionLevel.USER)]
[PacketDelivery(DeliveryMethod.UnreliableSequenced, 1)]
public ValueTask HandleMoveInputAsync(IPacketContext<EntityMoveInput> context)
{
    // kiểm tra hợp lệ, rồi đưa vào hàng đợi cho tick tiếp theo của thế giới
}
```

Handler không đụng tới trạng thái game. Nó xác định kết nối logic và đưa đầu vào vào hàng đợi; thế giới áp dụng nó ở tick cố định kế tiếp. Chiến đấu hoạt động tương tự: client gửi đầu vào tấn công, máy chủ kiểm tra và quyết định kết quả, và mọi người chơi thấy cùng một kết quả. Các hành động ít thường xuyên hơn, như nhặt vật phẩm, thêm `[PacketRateLimit]` trên handler.

Xem thêm: [Packet handlers](./application/packet-handlers.md), [Permission level](../api/security/permission-level.md), [Middleware usage](./application/middleware-usage.md).

## 4. Dùng TCP và UDP đúng thế mạnh

Carbon gửi trạng thái game cần tin cậy qua TCP và lưu lượng nhạy với độ trễ qua UDP, đồng thời ánh xạ cả hai về một phiên logic.

| Lưu lượng | Transport | Cách chuyển |
| :--- | :--- | :--- |
| Đăng nhập, nhân vật, túi đồ, chunk bản đồ, spawn | TCP | Tin cậy, có thứ tự |
| Đầu vào di chuyển (client tới máy chủ) và gói delta thực thể (máy chủ tới client) | UDP | Không tin cậy, có số thứ tự |
| Đầu vào tấn công và đòn đánh | UDP | Tin cậy, không cần thứ tự |

Phía UDP không mở cho bất kỳ ai. Client hoàn tất handshake TCP trước, nhờ đó hai bên có một phiên được mã hóa; sau đó máy chủ cấp một datagram ticket qua phiên này, và các gói UDP được bảo vệ bằng một thuật toán mã hóa có xác thực. Nếu tường lửa chặn UDP, client tiếp tục chơi chỉ qua TCP. Đóng kết nối TCP cũng đóng kết nối UDP đi kèm, nhưng riêng việc UDP rớt không làm người chơi bị đá ra.

Xem thêm: [Datagram server](./networking/datagram-server.md), [Datagram security](./networking/datagram-security.md), [Handshake](../api/security/handshake.md).

## 5. Tick thế giới và đẩy trạng thái ra ngoài

Thế giới không phản ứng với từng gói tin. Một `PeriodicTimer` điều khiển tick cố định: nó lấy hết các lệnh đang đợi, chạy AI, vật lý và gameplay, thu thập các thay đổi mà mỗi người chơi nhìn thấy, rồi gửi chúng thành một gói delta thực thể. Các gói tin gửi đi được thuê từ pool thay vì cấp phát mới, vì đường tick không được tạo rác.

Xem thêm: [Packet pooling](../api/runtime/pooling/packet-pooling.md), [Object pooling](../api/framework/memory/object-pooling.md).

## 6. Kết nối client bằng SDK

Client desktop mở một `TcpSession` với các tùy chọn phù hợp cho kết nối game sống lâu: mã hóa yêu cầu theo mặc định, thăm dò keep-alive, resume phiên với phương án dự phòng là handshake mới, và đồng bộ thời gian. Sau đó nó gắn một `DatagramSession` lên trên phiên TCP:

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
await udp.ConnectAsync(host, null, ct);   // nếu lỗi, chỉ dùng TCP
```

Vì máy chủ giữ quyền quyết định, client dự đoán chuyển động của chính mình ở cục bộ và hiệu chỉnh khi snapshot từ máy chủ tới; những người chơi khác được nội suy từ các snapshot gần nhất. Đây là mã game xây trên Nalix, không phải một phần của Nalix.

Xem thêm: [TCP session](../api/sdk/tcp-session.md), [Datagram session](../api/sdk/datagram-session.md), [Resume extensions](../api/sdk/resume-extensions.md), [Connecting clients](./networking/connecting-clients.md).

:::note[Client trình duyệt]
Máy chủ Carbon cũng có thể gắn một listener WebSocket, và thư mục `wasm/` được dành cho client trình duyệt. Tại thời điểm viết, client đó chưa được xây dựng. Để có một thiết lập trình duyệt chạy được với Nalix, xem [Blazor WebAssembly](./blazor-wasm.md).
:::

## Điều rút ra

- Đặt gói tin trong một dự án dùng chung và để cả hai phía cùng tham chiếu.
- Giữ handler mỏng: kiểm tra, đưa vào hàng đợi, trả về.
- Dùng một phiên logic trên nhiều transport, và chọn cách chuyển cho từng gói tin.
- Xác thực kênh datagram thông qua phiên luồng đã mã hóa thay vì tin UDP thô.
- Coi pool và giới hạn kết nối là một phần của thiết kế, không phải việc tinh chỉnh về sau.
