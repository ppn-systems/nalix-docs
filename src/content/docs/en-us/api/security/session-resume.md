---
title: Session Resumption Protocol
description: Session resumption enables low-latency reconnection by bypassing the full X25519 handshake. It allows clients to re-establish a secure session using previously negotiated symmetric secrets and a valid session token.
section: API Reference
package: Nalix.Codec / Nalix.Network
---

Session resumption enables low-latency reconnection by bypassing the full X25519 handshake. It allows clients to re-establish a secure session using previously negotiated symmetric secrets and a valid session token.

## Source Mapping

- `src/Nalix.Codec/ProtocolFrames/Session/SessionResume.cs`
- `src/Nalix.Runtime/Handlers/SessionHandlers.cs`
- `src/Nalix.Runtime/Internal/Sessions/SecureSession.cs`
- `src/Nalix.Runtime/Internal/Sessions/SessionResumeProof.cs`
- `src/Nalix.Runtime/Sessions/SessionService.cs`
- `src/Nalix.Abstractions/Networking/Sessions/ISessionService.cs`
- `src/Nalix.Abstractions/Networking/Sessions/ISessionFactory.cs`
- `src/Nalix.Abstractions/Networking/Sessions/ISessionStore.cs`
- `src/Nalix.SDK/Transport/Extensions/ResumeExtensions.cs`

## 1. Design & Rationale

Nalix uses the `SessionResume` packet with a `Stage` state machine to manage session state. The packet supports `REQUEST` and `RESPONSE` stages so the server can restore or reject a session in a single round-trip.

- **Atomic Resumption**: The server applies the restored session snapshot and returns a fresh response token in a single round-trip.
- **Stateless Re-entry**: A session can be resumed immediately as long as the 8-byte `SessionToken` and its associated `Secret` are valid.
- **Token Rotation**: The server can return a rotated `SessionToken` in a successful response.

---

## 2. Handshake vs. Resumption

```mermaid
sequenceDiagram
    participant C as Client (SDK)
    participant S as Server (Runtime)
    
    Note over C, S: Option A: Full Handshake (Standard)
    C->>S: SessionInit (PublicKey, Nonce)
    S->>C: SessionChallenge (PublicKey, Nonce, Proof)
    C->>S: SessionProof (Proof)
    S->>C: SessionEstablished (Proof, SessionToken)
    
    Note over C, S: Option B: Session Resume (Fast)
    C->>S: SessionResume [Stage=REQUEST, Token=T1]
    S->>C: SessionResume [Stage=RESPONSE, Token=T2, Reason=NONE] (encrypted)
```

---

## 3. Protocol Specification

### Packet Shape

`SessionResume` is a fixed-size signal packet carrying the stage, session token, proof, and result reason needed for resumption.

---

## 4. Implementation Details

### Server Handling Logic (`SessionHandlers.HandleAsync`)

When a `SessionResume` (`0x0002`, `SESSION_SIGNAL`) request arrives at `SessionHandlers.HandleAsync`:

0. Datagram connections are ignored: session control runs on the stream connection only. A missing `ISessionService` is answered with `SERVICE_UNAVAILABLE`, and a request on a connection whose handshake is already established with `STATE_VIOLATION`.
1. The incoming packet is validated to ensure the `Stage` (`SessionResumeStage.REQUEST`), `SessionToken`, and `Proof` fields are structurally sound.
2. The server calls `ISessionService.ConsumeAsync(packet.SessionToken, entry => ...)` to atomically validate and consume the stored `SessionEntry`.
3. Inside the predicate, it verifies `Proof` in constant time using `HmacKeccak256.Compute` over the 16-byte buffer `SessionToken (8B LE) || TimeWindow (8B LE, UnixSeconds / 30)` across the `[t - 1, t, t + 1]` time windows (30-second buckets). A snapshot without a secret or cipher suite is rejected. A rejected proof does not consume the token.
4. If validation succeeds, the runtime restores the connection's `Secret`, `Algorithm`, `Level`, and saved attributes, marks the handshake state as established, and restores the transport sequence state (`SendSequence.Reset(...)` and a receive counter with its 32-slot reorder window re-marked as seen), so frames recorded before the resume cannot be replayed. If the original connection is still open in the hub, the session is taken over from it: its current `Level`, `UserId` and attributes replace the saved ones, the higher of the saved and live sequence numbers is used, and the original connection is closed. If it closes during the takeover, the request fails with `SESSION_EXPIRED`.
5. The runtime persists the live connection under its new `ConnectionId` (`newToken`) via `ISessionService.SaveSessionAsync(connection)`, computes a server response proof (`HmacKeccak256` over `"nalix.resume.response" || newToken (8B LE) || TimeWindow (8B LE)`; the label keeps it apart from a request proof), and sends `SessionResume` (`Stage = RESPONSE`, `SessionToken = newToken`, `Reason = ProtocolReason.NONE`, `Proof = responseProof`). This response is encrypted with the restored session key. A store failure does not withhold it.
6. If validation, token lookup, or proof verification fails (`MALFORMED_PACKET`, `SESSION_EXPIRED`, ...), the server sends a `SessionResume` (`Stage = RESPONSE`, `SessionToken = 0`) with the failure `ProtocolReason` in plaintext, waits `50` ms, and closes the connection.

---

## 5. Security & Operations

- **Token Confidentiality**: While the token is not a replacement for the symmetric secret, it should be treated as sensitive material as it identifies an active session.
- **Rotation Policy**: Clients must update their local `session.State.SessionToken` immediately upon receiving a successful `RESPONSE`. The SDK already does this in `src/Nalix.SDK/Transport/Extensions/ResumeExtensions.cs`.
- **Invalidation**: Sessions are invalidated upon explicit disconnect or after the configured session-store TTL (Time-To-Live) expires.

---

## Related Documentation

- [Handshake Protocol (X25519)](./handshake.md)
- [Session Contracts](../abstractions/session-contracts.md)
- [Snowflake Identifiers](../framework/snowflake.md)
- [SDK Resume Extensions](../sdk/resume-extensions.md)
