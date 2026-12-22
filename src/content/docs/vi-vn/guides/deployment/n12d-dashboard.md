---
title: Giám sát với n12d
description: n12d là dashboard chính thức của máy chủ Nalix. Nó chạy trên trình duyệt tại n12d.ppnsys.com, hiển thị số liệu trực tiếp, lịch sử và sự cố của máy chủ đang chạy qua WebSocket mã hóa.
section: Guides
---

**n12d** là dashboard chính thức của máy chủ Nalix. Nó chạy trên trình duyệt và đọc số liệu trực tiếp từ tiến trình máy chủ, qua chính WebSocket mã hóa mà máy chủ đã hỗ trợ. Bạn không cần cài agent, HTTP endpoint hay cơ sở dữ liệu số liệu nào.

- **Mở dashboard:** [n12d.ppnsys.com](https://n12d.ppnsys.com)
- **Mã nguồn:** [github.com/ppn-systems/n12d](https://github.com/ppn-systems/n12d) (Apache 2.0)

![Màn hình tổng quan của n12d với CPU, bộ nhớ, cấp phát, kết nối và lưu lượng trên cùng một trục thời gian](/assets/n12d/overview.png)

## Bạn có gì

- **Báo cáo trực tiếp** về tiến trình, điều phối, tác vụ, bộ đệm, kết nối, phiên, bộ giới hạn tốc độ, listener và nhiều phần khác. Bấm vào một con số để xem biểu đồ của nó.
- **Kết luận về sức khỏe máy chủ.** Quá tải kéo dài, lỗi lặp lại và rò rỉ được phát hiện ngay trong trình duyệt và tóm tắt thành một dòng.
- **Ngưỡng của riêng bạn.** Đặt mức cao nhất hoặc thấp nhất cho một số liệu và thời gian cho phép; khi vượt ngưỡng, nó được đưa vào kết luận.
- **Thông báo** khi có sự cố nghiêm trọng hoặc mất kết nối, trong lúc dashboard đang mở ở nền.
- **Lịch sử.** Xem lại những ngày máy chủ đã ghi và xuất ra Excel, CSV hoặc JSON.
- **Tiếng Anh và tiếng Việt**, giao diện sáng và tối, cài được như ứng dụng trên máy tính và điện thoại.

## Cách kết nối

```mermaid
sequenceDiagram
    participant B as n12d (browser)
    participant S as Nalix server + Nalix.Observability

    B->>S: WebSocket connect and Nalix handshake
    B->>S: ObservabilityAccess (access key)
    S-->>B: OBSERVER permission
    loop every sample
        B->>S: RuntimeObservation request
        S-->>B: JSON reports (encrypted)
    end
```

Khóa truy cập chỉ mở báo cáo: nó nâng kết nối lên `PermissionLevel.OBSERVER` và không cao hơn.

## 1. Thêm phần mở rộng vào máy chủ

`Nalix.Observability` không phải là gói NuGet. Tải `Nalix.Observability.zip` từ [các bản phát hành của Nalix](https://github.com/ppn-systems/nalix/releases), đúng phiên bản với các gói Nalix khác bạn đang dùng, rồi tham chiếu hai assembly trong đó:

```xml
<ItemGroup>
  <Reference Include="Nalix.Observability" HintPath="libs/Nalix.Observability.dll" />
  <Reference Include="Nalix.Observability.Contracts" HintPath="libs/Nalix.Observability.Contracts.dll" />
</ItemGroup>
```

Sau đó bật nó lên, cùng với kết nối bảo mật và một listener WebSocket:

```csharp
using Nalix.Hosting;
using Nalix.Hosting.Protocols;
using Nalix.Observability;

await using NetworkApplication app = NetworkApplication.CreateBuilder()
    .UseSecureConnections()
    .UseObservability()
    .MapWebSocket<DefaultProtocol>()
        .OnPort(57207)
        .WithPath("/ws/")
        .Bind()
    .Build();

await app.RunAsync();
```

`UseSecureConnections()` là bắt buộc, vì dashboard thực hiện handshake của Nalix và mọi gói tin quan sát đều được mã hóa.

## 2. Lấy khóa truy cập

Nếu `observability.private` chưa có trong thư mục cấu hình của máy chủ, `UseObservability()` tạo tệp này với một khóa ngẫu nhiên gồm 64 ký tự thập lục phân. Để đặt tệp ở nơi khác, hãy truyền đường dẫn: `UseObservability("/etc/myapp/observability.private")`.

:::warning[Giữ khóa như mật khẩu]
Ai có khóa đều đọc được báo cáo của máy chủ. Đừng commit tệp này hoặc đặt khóa trong ứng dụng client. Sau năm lần sai khóa, kết nối bị từ chối các lần thử tiếp theo.
:::

## 3. Kết nối

Mở [n12d.ppnsys.com](https://n12d.ppnsys.com) rồi nhập host, cổng, đường dẫn WebSocket và khóa truy cập.

| Máy chủ | Host và cổng | Bảo mật (`wss://`) |
| :--- | :--- | :--- |
| Trên máy của bạn | `localhost`, `57207` | Tắt |
| Công khai, sau proxy TLS | tên miền của bạn, `443` | Bật |

Dashboard được phục vụ qua HTTPS, và trình duyệt chặn `ws://` không mã hóa từ trang HTTPS tới mọi host ngoài máy của bạn. Nalix không tự kết thúc TLS, nên hãy đặt một proxy phía trước máy chủ ở xa: xem [Reverse Proxy & TLS](./reverse-proxy-tls.md).

Nếu bạn đặt `AllowedOrigins` cho listener WebSocket, hãy thêm origin của dashboard, nếu không máy chủ sẽ từ chối kết nối:

```ini
[NetworkWebSocket]
AllowedOrigins = https://example.com,https://n12d.ppnsys.com
```

## Lịch sử

`UseObservability()` còn ghi các số liệu dạng số xuống đĩa để dashboard hiển thị được những ngày đã qua.

![Màn hình lịch sử của n12d với giá trị trung bình và lớn nhất của các số liệu đã ghi](/assets/n12d/history.png)

| Tùy chọn | Mặc định | Mô tả |
| :--- | :--- | :--- |
| `HistoryEnabled` | `true` | `false` chỉ giữ báo cáo trực tiếp. |
| `HistoryInterval` | 10 giây | Thời gian giữa hai lần lấy mẫu, tối thiểu một giây. |
| `HistoryRetentionDays` | `7` | Số ngày được giữ, tính cả hôm nay; tệp cũ hơn bị xóa. |
| `HistoryDirectory` | `observability-history` trong thư mục dữ liệu | Nơi ghi các tệp theo ngày. |
| `HistoryTargets` | tiến trình, kết nối, điều phối, phiên | Các hệ thống con được ghi lại. |

```csharp
builder.UseObservability(options =>
{
    options.HistoryInterval = TimeSpan.FromSeconds(5);
    options.HistoryRetentionDays = 14;
});
```

## Xử lý sự cố

- **Không kết nối được tới máy chủ:** kiểm tra host, cổng và đường dẫn, và `wss://` phải bật với máy chủ ở xa, tắt với máy chủ cục bộ không có TLS.
- **Khóa bị từ chối:** so sánh với `observability.private` trên máy chủ. Nếu tệp tồn tại nhưng không chứa khóa hợp lệ, máy chủ dùng một khóa ngẫu nhiên không được ghi ở đâu cả; hãy sửa hoặc xóa tệp rồi khởi động lại.
- **Trình duyệt bị từ chối dù địa chỉ đúng:** kiểm tra `AllowedOrigins`.

## Các trang nên đọc tiếp

- [Danh mục kiểm tra Production](./production-checklist.md)
- [Reverse Proxy & TLS](./reverse-proxy-tls.md)
- [WebSocket Options](../../api/options/network/websocket-options.md)
- [Bảo mật máy chủ](../securing-your-server.md)
