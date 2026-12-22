---
title: Session Rekey
description: Session rekey allows mid-session symmetric key rotation to prevent sequence counter overflows and limit the cryptographic exposure window of long-lived connections.
section: API Reference
package: Nalix.Codec / Nalix.Network
---

Session rekey allows mid-session symmetric key rotation to prevent sequence counter overflows and limit the cryptographic exposure window of long-lived connections.

## Source Mapping

- `src/Nalix.SDK/Transport/Extensions/RekeyExtensions.cs` — Client SDK extension
- `src/Nalix.Runtime/Handlers/SystemControlHandlers.cs` — Server-side control handler
- `src/Nalix.Runtime/Internal/Sessions/SecureSession.cs` — Server-side key and counter changes

## How It Works

### Key Rotation Flow

```mermaid
sequenceDiagram
    participant C as Client (SDK)
    participant S as Server (Runtime)

    C->>C: Derive new key: newKey = HandshakeX25519.DeriveRekeySecret(currentSecret)
    C->>S: Control (Type = SESSION_REKEY, SequenceId = seq, encrypted under K_n)
    C->>C: Switch session.State.Secret = newKey (K_{n+1}) and reset sequence counters
    S->>S: Validate handshake, connection.Secret = HandshakeX25519.DeriveRekeySecret(connection.Secret) (K_{n+1})
    S->>S: Reset send+receive sequence counters
    S->>C: Control (Type = SESSION_REKEY_ACK, SequenceId = seq, encrypted under K_{n+1})
```

### When to Rekey

- **Sequence counter overflow**: Each direction uses a 32-bit frame counter as part of the nonce, and encrypted sends are refused once it comes within 1,000,000 of its maximum. Rekey resets both counters.
- **Exposure window reduction**: Rotating keys limits the data encrypted under a single key.
- **Long-lived sessions**: Game servers, IoT connections, and persistent dashboards should rekey periodically.

### Client-Side Usage

The SDK provides `RekeyAsync()` on `TransportSession`:

```csharp
using Nalix.SDK.Transport;

// Rekey after every 50,000 packets or on a timer
await session.RekeyAsync();
```

The extension method:

1. Derives the new session key (`K_{n+1}`) from the current secret (`K_n`) using HKDF.
2. Sends a `Control` packet with `Type = SESSION_REKEY` encrypted under `K_n`.
3. Switches `session.State.Secret` to `K_{n+1}` and resets local sequence counters so it can decrypt the server's `SESSION_REKEY_ACK` (which is encrypted under `K_{n+1}`). On TCP and WebSocket the switch runs under the send lock right after the request is written (`SendThenSwitchAsync`), so no frame encrypted with the old key can follow the request on the wire.
4. Awaits `SESSION_REKEY_ACK` from the server (correlated by `SequenceId`), within `Options.ConnectTimeoutMillis` (`5000` ms when that is `0`).

If the request never left, nothing changes. If it was written on an ordered transport (TCP, WebSocket) and only the acknowledgement is late or lost, the new key is kept, because the server switches as soon as it reads the request. On an unordered transport the previous key is restored.

### Server-Side Behavior

The `SystemControlHandlers.HandleSessionRekey` handler:

1. Confirms the handshake has been established (`connection.GetRuntimeState().HandshakeEstablished`) and the control packet arrived encrypted (`context.EncryptedOnWire`).
2. Computes the next key generation: `connection.Secret = HandshakeX25519.DeriveRekeySecret(connection.Secret)`.
3. Resets the connection transport's send and receive sequence counters (`connection.Transport.SendSequence.Reset()` / `ReceiveSequence.Reset()`).
4. Responds with `Control(SESSION_REKEY_ACK)` using the same `SequenceId` for correlation. The key change, the counter reset and this acknowledgement run under the transport send lock, so no other frame goes out between them.
5. Saves the session again when an `ISessionService` is registered, so a later resume is checked against the new key.

### Protocol Packet

| Packet | OpCode | Direction | Fields |
| --- | --- | --- | --- |
| `Control` | `SYSTEM_CONTROL` | Client → Server | `Type = SESSION_REKEY`, `SequenceId` |
| `Control` | `SYSTEM_CONTROL` | Server → Client | `Type = SESSION_REKEY_ACK`, `SequenceId` matches request |

## Security Notes

- The control packet travels encrypted (`[PacketEncryption(true)]` on connection) — it travels under the current session cipher.
- Both parties derive the new key using HKDF-Expand with a static label `nalix-session/rekey`. No keys are sent directly over the wire, providing perfect forward secrecy for session rekeying.
- Rekey is a stream-connection feature: `HandleSessionRekey` returns without acting for a datagram session, and the client's `RekeyAsync` throws `NotSupportedException` on a `DatagramSession`. A `DatagramSession` derives its own keys from the stream secret at connect time and runs its own key update.
- If the handshake has not been established, the connection is disconnected immediately.
- Sequence counter reset prevents stale or replayed frames from the previous key period from being accepted.

## Related APIs

- [Session Resume](./session-resume.md)
- [Handshake Protocol](./handshake.md)
- [AEAD and Envelope](./aead-and-envelope.md)
