---
title: Client TypeScript
description: Kết nối trang web hoặc ứng dụng Node.js với máy chủ Nalix qua WebSocket bằng gói npm @ppnsys/nalix-sdk. Bao gồm request, tin đẩy, luồng, xử lý lỗi, kết nối lại và các quy tắc của trình duyệt.
section: Guides
---

`@ppnsys/nalix-sdk` kết nối trang web và ứng dụng Node.js (22 trở lên) với máy chủ Nalix qua WebSocket. Nếu client viết bằng .NET và chạy trong trình duyệt, xem [Blazor WebAssembly](../blazor-wasm.md).

## 1. Cài đặt

```bash
npm install @ppnsys/nalix-sdk
```

Sinh `packets.ts` từ contract của bạn bằng [NxProto](./nxproto.md) rồi chép vào project.

## 2. Kết nối và gửi request

```typescript
import { NalixClient } from '@ppnsys/nalix-sdk';
import { LoginReply, LoginRequest, LoginStatus } from './packets.js';

const client = await NalixClient.connect('ws://localhost:57207/ws/');

const login = new LoginRequest({ user: 'ana', password: 'secret' });
const reply = await client.request(login, LoginReply);

if (reply.status === LoginStatus.Accepted) {
  console.log(`signed in as ${reply.userId}`);
}
```

`connect` mở kết nối và thực hiện handshake. Đường dẫn phải khớp với `WithPath(...)` trên máy chủ, kể cả dấu gạch chéo ở cuối.

## 3. Nhận tin máy chủ đẩy về

```typescript
client.on(ChatMessage, (chat) => console.log(`${chat.sender}: ${chat.text}`));

client.send(new ChatMessage({ text: 'hello', sentAt: new Date() }));
```

Khi vòng lặp tiện hơn callback, hãy dùng channel. Channel bỏ gói tin cũ nhất khi đầy:

```typescript
const chats = client.channel(ChatMessage, { capacity: 100 });

for await (const chat of chats) {
  console.log(chat.text);
}
```

## 4. Đọc một luồng

Handler trả về `IAsyncEnumerable<T>` sẽ trả lời một request bằng nhiều gói tin:

```typescript
const query = new HistoryQuery({ limit: 50 });

for await (const item of client.stream(query, HistoryItem, { inactivityTimeoutMs: 10_000 })) {
  console.log(item.text);
}
```

## Xử lý lỗi

`request` bị reject với một `NalixStatus` có `code` và `message`. Còn `tryRequest` trả về lỗi dưới dạng giá trị:

```typescript
const outcome = await client.tryRequest(login, LoginReply, {
  timeoutMs: 2000, // per attempt
  retryCount: 3, // extra attempts after a timeout
  deadlineMs: 10_000, // everything together
});

if (!outcome.ok) {
  console.log(outcome.kind, outcome.error.message);
}
```

Chỉ thử lại những request có thể chạy hai lần: câu trả lời có thể bị mất sau khi máy chủ đã làm xong việc.

## Kết nối lại và ghim khóa máy chủ

```typescript
// HandshakeHandlers.ServerPublicKey of your server, 64 hexadecimal characters
const serverPublicKey = Uint8Array.from(hexKey.match(/../g)!, (byte) => parseInt(byte, 16));

const client = new NalixClient({
  url: 'wss://example.com/ws/',
  autoReconnect: true,
  heartbeatIntervalMs: 15_000,
  serverPublicKey,
});

client.onReauthenticate = () => signIn(client);

await client.connect();
await client.connectWithResume();
```

- `autoReconnect` mặc định tắt, heartbeat cũng vậy. Heartbeat ngắt kết nối sau ba lần không nhận được phản hồi.
- Sau khi kết nối lại, client nối lại phiên cũ. Nếu máy chủ không còn nhớ phiên đó, client chạy handshake đầy đủ và gọi `onReauthenticate`, nơi bạn đăng nhập lại cho người dùng.
- Nếu không có `serverPublicKey`, khóa đầu tiên sẽ được tin. `onServerKeyTrusted` trao khóa đó cho bạn để lưu lại và ghim từ đó về sau.

## Trong trình duyệt

- **Trang HTTPS cần `wss://`.** Trình duyệt chặn `ws://` từ trang HTTPS tới mọi host ngoài máy của chính người dùng. Nalix không tự kết thúc TLS, nên hãy đặt một proxy phía trước: xem [Reverse Proxy & TLS](../deployment/reverse-proxy-tls.md).
- **Cho phép origin của bạn.** Đặt `AllowedOrigins` thành địa chỉ trang web của bạn, nếu không, bất kỳ trang nào khác cũng có thể mở kết nối từ trình duyệt của người truy cập: xem [WebSocket Options](../../api/options/network/websocket-options.md).
- **Đóng gói.** Gói này gồm các ES module và chỉ phụ thuộc vào các gói mật mã `@noble`.

## Nếu bạn đã quen Nalix.SDK

| C# | TypeScript |
| :--- | :--- |
| `SendAsync` | `send` |
| `RequestAsync<T>`, `TryRequestAsync<T>` | `request`, `tryRequest` |
| `StreamAsync` | `stream` |
| `SubscribeChannel`, `AwaitPacketAsync` | `channel`, `waitFor` |
| `On<T>`, `OnOnce` | `on`, `once` |
| `PingAsync`, `SyncTimeAsync` | `ping`, `syncTime` |

Client còn gửi được JSON mà không cần gói tin sinh sẵn, đổi thuật toán mã hóa và hủy bằng `AbortSignal`: xem [hướng dẫn TypeScript](https://github.com/ppn-systems/nalix-native/blob/main/docs/guides/typescript.md) trong repository.
