---
title: C Library
description: Use libnalix to connect C, C++ and every other language that can call C to a Nalix server over TCP or WebSocket. Covers downloading, linking, requests, pushes, streams and building it yourself.
section: Guides
---

`libnalix` is the Rust client with a C interface. C and C++ use it directly. Go, Swift, Kotlin, Python and game engines call it through their C bindings. One header, `nalix.h`, documents every function.

## 1. Get the library

Download `libnalix` for Linux, Windows or macOS from the [releases](https://github.com/ppn-systems/nalix-native/releases). On Linux it needs glibc 2.28 or later.

```bash
curl -LO https://github.com/ppn-systems/nalix-native/releases/download/v0.3.0/libnalix-linux-x64.zip
unzip libnalix-linux-x64.zip
```

| Folder | Content |
| :--- | :--- |
| `include` | `nalix.h` |
| `lib` | The shared and the static library |
| `bin` | `nalix.dll`, on Windows only |

For Android and iOS, [build it yourself](#build-it-yourself).

Generate `packets.h`, `packets.c`, `packets_client.h` and `packets_client.c` from your contracts with [NxProto](./nxproto.md).

## 2. Connect and talk to the server

```c
#include "nalix.h"
#include "packets_client.h"
#include <stdio.h>

/* Pushes from the server. Runs on a background thread. */
static void on_packet(const nalix_packet_t *received, void *user_data)
{
    (void)user_data;
    ChatMessage chat;
    if (chat_message_read(&chat, received) == NALIX_OK) {
        printf("%.*s\n", (int)chat.text.length, (const char *)chat.text.data);
        chat_message_free(&chat);
    }
}

static nalix_status_t sign_in(nalix_session_t *session)
{
    LoginRequest login;
    login_request_init(&login);
    login.user = text_of("ana");
    login.password = text_of("secret");

    nalix_packet_t received;
    nalix_status_t status = login_request_request(session, &login, 0, &received);
    if (status != NALIX_OK) return status;

    LoginReply reply;
    status = login_reply_read(&reply, &received);
    nalix_packet_free(&received);
    if (status != NALIX_OK) return status;

    printf("signed in: %s\n", reply.status == LOGIN_STATUS_ACCEPTED ? "yes" : "no");
    return NALIX_OK;
}

static nalix_status_t say_hello(nalix_session_t *session)
{
    ChatMessage message;
    chat_message_init(&message);
    message.text = text_of("hello");
    return chat_message_send(session, &message);
}

int main(void)
{
    nalix_config_t config;
    nalix_config_init(&config, "tcp://127.0.0.1:57206");

    nalix_session_t *session;
    if (nalix_session_create(&config, &session) != NALIX_OK) return 1;
    nalix_session_on_packet(session, on_packet, NULL);

    if (nalix_session_connect_with_resume(session, NULL) != NALIX_OK ||
        sign_in(session) != NALIX_OK || say_hello(session) != NALIX_OK) {
        nalix_error_t error;
        nalix_last_error(&error);
        fprintf(stderr, "%s: %s\n", nalix_status_name(error.code), error.message);
    }

    getchar(); /* wait for pushes until Enter is pressed */
    nalix_session_destroy(session);
    return 0;
}
```

- The address is `tcp://host:port`, `ws://host:port/path` or `wss://host/path`.
- Calls block and may come from any thread. Callbacks run one at a time on a background thread of the session.
- `nalix_last_error` describes the last failed call on the current thread.
- Free every received packet with `nalix_packet_free`, and generated packets with text or arrays with their own `_free` function.

## 3. Compile and link

```bash
cc app.c packets.c packets_client.c -I. -Ilibnalix-linux-x64/include -Llibnalix-linux-x64/lib -lnalix -Wl,-rpath,"$PWD/libnalix-linux-x64/lib" -o app
```

With the static library, also link the system libraries:

| System | Libraries |
| :--- | :--- |
| Linux | `-lpthread -lm -ldl` |
| macOS | `-framework Security -framework CoreFoundation` |
| Windows | `ws2_32 ntdll userenv bcrypt advapi32 dbghelp` |

## Read a stream

```c
static void print_history(nalix_session_t *session)
{
    HistoryQuery query;
    history_query_init(&query);
    query.limit = 50;

    nalix_stream_t *items;
    if (history_query_stream(session, &query, 0, &items) != NALIX_OK) return;

    HistoryItem item;
    bool last = false;
    while (!last && history_item_next(&item, items) == NALIX_OK) {
        printf("%.*s\n", (int)item.text.length, (const char *)item.text.data);
        last = item.is_end_of_stream;
        history_item_free(&item);
    }
    nalix_stream_close(items);
}
```

## Reconnect and pin the server key

Set these before `nalix_session_create`:

```c
config.auto_reconnect = true;
config.keep_alive_interval_ms = 15000;
config.server_public_key = server_key; /* 32 bytes */
```

Without `server_public_key`, the first key is trusted. Read it with `nalix_session_trusted_server_key`, store it and pin it from then on.

## Build it yourself

Install [Rust](https://rustup.rs) 1.85 or later, then:

```bash
git clone --branch v0.3.0 https://github.com/ppn-systems/nalix-native.git
cd nalix-native
cargo build --release --manifest-path clients/native/Cargo.toml
```

The shared and the static library are in `clients/native/target/release`, and the header is `clients/native/include/nalix.h`. For another platform, add its `--target`. Android and iOS ARM64 are only built by the project, not tested on a device.

## Packets without a client

`packets.h` and `packets.c` need no library besides the C standard library, so a microcontroller can use them to read and write packets. There is no client for microcontrollers: you have to provide the connection, handshake and encryption yourself. See [Using generated code alone](https://github.com/ppn-systems/nalix-native/blob/main/docs/guides/generated-code.md).
