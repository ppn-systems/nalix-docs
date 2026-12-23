---
title: Client Rust
description: Kết nối ứng dụng Rust với máy chủ Nalix qua TCP hoặc WebSocket bằng crate nalix-native. Bao gồm request, tin đẩy, luồng, kết nối lại và ghim khóa máy chủ.
section: Guides
---

Crate `nalix-native` kết nối ứng dụng Rust với máy chủ Nalix qua TCP hoặc WebSocket. Tên thư viện của nó là `nalix`. Cần Rust 1.85 trở lên.

## 1. Thêm crate

```toml
[dependencies]
nalix-native = "0.3"
```

Sinh `packets.rs` và `packets_client.rs` từ contract của bạn bằng [NxProto](./nxproto.md) rồi đặt cả hai vào `src`.

## 2. Kết nối và trao đổi với máy chủ

```rust
mod packets;
mod packets_client;

use nalix::{Session, SessionOptions};
use packets::{ChatMessage, DateTime, HistoryItem, HistoryQuery, LoginReply, LoginRequest, LoginStatus};

fn main() -> nalix::Result<()> {
    let session = Session::new(SessionOptions::new("tcp://127.0.0.1:57206"))?;
    session.connect_with_resume()?;

    // A request and its reply
    let login = LoginRequest { user: "ana".into(), password: "secret".into(), ..Default::default() };
    let reply: LoginReply = session.request(&login)?;
    if reply.status != LoginStatus::ACCEPTED {
        println!("refused: {:?}", reply.status);
        return Ok(());
    }
    println!("signed in as {}", reply.user_id);

    // Pushes from the server
    session.on(|chat: &ChatMessage| println!("{}: {}", chat.sender, chat.text)).detach();
    session.send(&ChatMessage { text: "hello".into(), sent_at: DateTime::now(), ..Default::default() })?;

    // Many packets that answer one request
    for item in session.stream::<HistoryItem>(&HistoryQuery { limit: 50, ..Default::default() })? {
        println!("{}", item?.text);
    }

    session.disconnect();
    Ok(())
}
```

- Địa chỉ có dạng `tcp://host:port`, `ws://host:port/path` hoặc `wss://host/path`.
- `connect_with_resume` mở kết nối, sau đó nối lại phiên nếu đã có, hoặc thực hiện handshake.
- Các lời gọi sẽ chặn luồng gọi. Sao chép một `Session` rất nhẹ và nó dùng được từ mọi luồng, nên các request có thể chạy song song mà không cần async runtime.
- `detach` giữ đăng ký nhận tin cho đến hết đời của phiên.

Trong vòng lặp game, hãy dùng channel và đọc mỗi khung hình một lần. `try_receive` không bao giờ chặn.

## Kết nối lại và ghim khóa máy chủ

```rust
use nalix::{Session, SessionOptions};
use std::time::Duration;

fn open(server_key: [u8; 32]) -> nalix::Result<Session> {
    let mut options = SessionOptions::new("wss://example.com/ws/");
    options.auto_reconnect = true;
    options.keep_alive_interval = Some(Duration::from_secs(15));
    options.server_public_key = Some(server_key);

    let session = Session::new(options)?;
    session.connect_with_resume()?;
    Ok(session)
}
```

Nếu không có `server_public_key`, khóa đầu tiên sẽ được tin. Hãy lưu khóa từ `on_server_key_trusted` và ghim nó từ đó về sau. Khi máy chủ không còn nhớ phiên sau khi kết nối lại, `on_reauthenticate` sẽ chạy, nơi bạn đăng nhập lại cho người dùng.

## Không dùng TLS

Tính năng `tls` mặc định bật và cho phép `wss://`. Nếu bạn chỉ dùng `tcp://` hoặc `ws://`, hãy tắt nó để bỏ mọi phụ thuộc C và assembly:

```toml
[dependencies]
nalix-native = { version = "0.3", default-features = false }
```

Trong cả hai trường hợp, mã hóa của Nalix vẫn hoạt động.

## Nếu bạn đã quen Nalix.SDK

| C# | Rust |
| :--- | :--- |
| `SendAsync` | `send` |
| `RequestAsync<T>` | `request`, `request_with` |
| `StreamAsync` | `stream`, `stream_with` |
| `SubscribeChannel`, `AwaitPacketAsync` | `channel`, `wait_for` |
| `On<T>`, `OnOnce` | `on`, `once` |

Xem thêm ví dụ trong [hướng dẫn Rust](https://github.com/ppn-systems/nalix-native/blob/main/docs/guides/rust.md) của repository.
