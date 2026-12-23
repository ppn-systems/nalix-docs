---
title: Thư viện C
description: Dùng libnalix để kết nối C, C++ và mọi ngôn ngữ gọi được C với máy chủ Nalix qua TCP hoặc WebSocket. Bao gồm tải về, liên kết, request, tin đẩy, luồng và cách tự build.
section: Guides
---

`libnalix` là client Rust với giao diện C. C và C++ dùng trực tiếp. Go, Swift, Kotlin, Python và các game engine gọi nó qua cơ chế gọi C của mình. Một header duy nhất, `nalix.h`, mô tả mọi hàm.

## 1. Lấy thư viện

Tải `libnalix` cho Linux, Windows hoặc macOS từ [các bản phát hành](https://github.com/ppn-systems/nalix-native/releases). Trên Linux, thư viện cần glibc 2.28 trở lên.

```bash
curl -LO https://github.com/ppn-systems/nalix-native/releases/download/v0.3.0/libnalix-linux-x64.zip
unzip libnalix-linux-x64.zip
```

| Thư mục | Nội dung |
| :--- | :--- |
| `include` | `nalix.h` |
| `lib` | Thư viện dùng chung và thư viện tĩnh |
| `bin` | `nalix.dll`, chỉ có trên Windows |

Với Android và iOS, hãy [tự build](#tự-build).

Sinh `packets.h`, `packets.c`, `packets_client.h` và `packets_client.c` từ contract của bạn bằng [NxProto](./nxproto.md).

## 2. Kết nối và trao đổi với máy chủ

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

- Địa chỉ có dạng `tcp://host:port`, `ws://host:port/path` hoặc `wss://host/path`.
- Các lời gọi sẽ chặn và có thể đến từ mọi luồng. Callback chạy lần lượt từng cái trên một luồng nền của phiên.
- `nalix_last_error` mô tả lời gọi thất bại gần nhất trên luồng hiện tại.
- Giải phóng mọi gói tin nhận được bằng `nalix_packet_free`, và gói tin sinh ra có chuỗi hoặc mảng bằng hàm `_free` riêng của nó.

## 3. Biên dịch và liên kết

```bash
cc app.c packets.c packets_client.c -I. -Ilibnalix-linux-x64/include -Llibnalix-linux-x64/lib -lnalix -Wl,-rpath,"$PWD/libnalix-linux-x64/lib" -o app
```

Với thư viện tĩnh, hãy liên kết thêm các thư viện hệ thống:

| Hệ thống | Thư viện |
| :--- | :--- |
| Linux | `-lpthread -lm -ldl` |
| macOS | `-framework Security -framework CoreFoundation` |
| Windows | `ws2_32 ntdll userenv bcrypt advapi32 dbghelp` |

## Đọc một luồng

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

## Kết nối lại và ghim khóa máy chủ

Đặt các giá trị này trước khi gọi `nalix_session_create`:

```c
config.auto_reconnect = true;
config.keep_alive_interval_ms = 15000;
config.server_public_key = server_key; /* 32 bytes */
```

Nếu không có `server_public_key`, khóa đầu tiên sẽ được tin. Hãy đọc khóa bằng `nalix_session_trusted_server_key`, lưu lại và ghim nó từ đó về sau.

## Tự build

Cài [Rust](https://rustup.rs) 1.85 trở lên, rồi chạy:

```bash
git clone --branch v0.3.0 https://github.com/ppn-systems/nalix-native.git
cd nalix-native
cargo build --release --manifest-path clients/native/Cargo.toml
```

Thư viện dùng chung và thư viện tĩnh nằm trong `clients/native/target/release`, còn header là `clients/native/include/nalix.h`. Để build cho nền tảng khác, thêm `--target` của nền tảng đó. Android và iOS ARM64 chỉ mới được dự án build, chưa thử trên thiết bị.

## Dùng gói tin mà không cần client

`packets.h` và `packets.c` không cần thư viện nào ngoài thư viện chuẩn của C, nên vi điều khiển có thể dùng chúng để đọc và ghi gói tin. Không có client cho vi điều khiển: bạn phải tự lo kết nối, handshake và mã hóa. Xem [Chỉ dùng mã sinh ra](https://github.com/ppn-systems/nalix-native/blob/main/docs/guides/generated-code.md).
