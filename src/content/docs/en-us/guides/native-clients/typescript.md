---
title: TypeScript Client
description: Connect a web page or a Node.js application to a Nalix server over WebSocket with the npm package @ppnsys/nalix-sdk. Covers requests, pushes, streams, errors, reconnecting and browser rules.
section: Guides
---

`@ppnsys/nalix-sdk` connects web pages and Node.js applications (22 or later) to a Nalix server over WebSocket. For a client written in .NET that runs in the browser, see [Blazor WebAssembly](../blazor-wasm.md).

## 1. Install

```bash
npm install @ppnsys/nalix-sdk
```

Generate `packets.ts` from your contracts with [NxProto](./nxproto.md) and copy it into your project.

## 2. Connect and send a request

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

`connect` opens the connection and performs the handshake. The path has to match `WithPath(...)` on the server, including the slash at the end.

## 3. Receive pushes

```typescript
client.on(ChatMessage, (chat) => console.log(`${chat.sender}: ${chat.text}`));

client.send(new ChatMessage({ text: 'hello', sentAt: new Date() }));
```

Where a loop suits better than a callback, use a channel. It drops the oldest packet when it is full:

```typescript
const chats = client.channel(ChatMessage, { capacity: 100 });

for await (const chat of chats) {
  console.log(chat.text);
}
```

## 4. Read a stream

A handler that returns `IAsyncEnumerable<T>` answers one request with many packets:

```typescript
const query = new HistoryQuery({ limit: 50 });

for await (const item of client.stream(query, HistoryItem, { inactivityTimeoutMs: 10_000 })) {
  console.log(item.text);
}
```

## Handle errors

`request` rejects with a `NalixStatus` that has a `code` and a `message`. `tryRequest` returns the failure instead:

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

Retry only requests that may run twice: a reply can get lost after the server has done the work.

## Reconnect and pin the server key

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

- `autoReconnect` is off by default, and so is the heartbeat. The heartbeat drops the connection after three missed answers.
- After a reconnect the client resumes the session. If the server no longer knows it, the client runs a full handshake and calls `onReauthenticate`, where you sign the user in again.
- Without `serverPublicKey`, the first key is trusted. `onServerKeyTrusted` hands it to you, so you can store it and pin it from then on.

## In the browser

- **HTTPS pages need `wss://`.** Browsers block `ws://` from an HTTPS page to any host other than the user's own machine. Nalix does not terminate TLS itself, so put a proxy in front of it: see [Reverse Proxy & TLS](../deployment/reverse-proxy-tls.md).
- **Allow your origin.** Set `AllowedOrigins` to the address of your site, or any other site can open a connection from a visitor's browser: see [WebSocket Options](../../api/options/network/websocket-options.md).
- **Bundling.** The package consists of ES modules and depends only on the `@noble` cryptography packages.

## Coming from Nalix.SDK

| C# | TypeScript |
| :--- | :--- |
| `SendAsync` | `send` |
| `RequestAsync<T>`, `TryRequestAsync<T>` | `request`, `tryRequest` |
| `StreamAsync` | `stream` |
| `SubscribeChannel`, `AwaitPacketAsync` | `channel`, `waitFor` |
| `On<T>`, `OnOnce` | `on`, `once` |
| `PingAsync`, `SyncTimeAsync` | `ping`, `syncTime` |

The client can also send JSON without generated packets, switch the cipher and cancel with an `AbortSignal`: see the [TypeScript guide](https://github.com/ppn-systems/nalix-native/blob/main/docs/guides/typescript.md) in the repository.
