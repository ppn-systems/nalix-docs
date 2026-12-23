---
title: Rust Client
description: Connect a Rust application to a Nalix server over TCP or WebSocket with the crate nalix-native. Covers requests, pushes, streams, reconnecting and pinning the server key.
section: Guides
---

The crate `nalix-native` connects Rust applications to a Nalix server over TCP or WebSocket. Its library is named `nalix`. It needs Rust 1.85 or later.

## 1. Add the crate

```toml
[dependencies]
nalix-native = "0.3"
```

Generate `packets.rs` and `packets_client.rs` from your contracts with [NxProto](./nxproto.md) and put both into `src`.

## 2. Connect and talk to the server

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

- The address is `tcp://host:port`, `ws://host:port/path` or `wss://host/path`.
- `connect_with_resume` connects, then resumes the session if there is one, or performs the handshake.
- Calls block. A `Session` is cheap to clone and works from any thread, so requests can run in parallel without an async runtime.
- `detach` keeps a subscription for as long as the session lives.

In a game loop, use a channel and read it once per frame. `try_receive` never blocks.

## Reconnect and pin the server key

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

Without `server_public_key`, the first key is trusted. Store it from `on_server_key_trusted` and pin it from then on. When the server no longer knows a session after a reconnect, `on_reauthenticate` runs, where you sign the user in again.

## Without TLS

The feature `tls` is on by default and allows `wss://`. If you only use `tcp://` or `ws://`, turn it off to get rid of all C and assembly dependencies:

```toml
[dependencies]
nalix-native = { version = "0.3", default-features = false }
```

The Nalix encryption stays on either way.

## Coming from Nalix.SDK

| C# | Rust |
| :--- | :--- |
| `SendAsync` | `send` |
| `RequestAsync<T>` | `request`, `request_with` |
| `StreamAsync` | `stream`, `stream_with` |
| `SubscribeChannel`, `AwaitPacketAsync` | `channel`, `wait_for` |
| `On<T>`, `OnOnce` | `on`, `once` |

More examples are in the [Rust guide](https://github.com/ppn-systems/nalix-native/blob/main/docs/guides/rust.md) in the repository.
