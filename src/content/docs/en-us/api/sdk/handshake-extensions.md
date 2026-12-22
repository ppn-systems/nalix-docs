---
title: Handshake Extensions
description: Reference for HandshakeExtensions.HandshakeAsync in Nalix.SDK.Transport.Extensions — authenticated X25519 ECDH key exchange, TOFU/pinned X25519 identity verification, and automatic Proof-of-Work challenge solving.
section: API Reference
package: Nalix.SDK
---

**Namespace:** `Nalix.SDK.Transport.Extensions`  
**Assembly:** `Nalix.SDK`

`HandshakeExtensions.HandshakeAsync` performs the client-side cryptographic handshake over any `ITransportSession` ([TcpSession](./tcp-session.md), [DatagramSession](./datagram-session.md), or [WebSocketSession](./websocket-session.md)), deriving a 32-byte symmetric key (`session.State.Secret`), enabling frame encryption (`session.State.EncryptionEnabled = true`), capturing the 8-byte `session.State.SessionToken`, and signaling `TransportSession.NotifyReady()`.

## Source Mapping

- `src/Nalix.SDK/Transport/Extensions/HandshakeExtensions.cs`
- `src/Nalix.SDK/Transport/Internal/ClientHandshake.cs`
- `src/Nalix.SDK/Options/TransportOptions.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionInit.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionChallenge.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionProof.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionEstablished.cs`
- `src/Nalix.Codec/ProtocolFrames/Session/SessionTofu.cs`
- `src/Nalix.Codec/ProtocolFrames/Security/ProofOfWorkChallenge.cs`
- `src/Nalix.Codec/ProtocolFrames/Security/ProofOfWorkProof.cs`

## Public Signature

```csharp
namespace Nalix.SDK.Transport.Extensions;

public static class HandshakeExtensions
{
    public static ValueTask HandshakeAsync(
        this ITransportSession session,
        CancellationToken ct = default);
}
```

## Multi-Stage Handshake State Machine

```mermaid
sequenceDiagram
    participant C as Client (ITransportSession)
    participant S as Server (HandshakeHandlers)

    Note over C: Generate ephemeral X25519 key pair (privC, pubC) and nonceC
    C->>S: SessionInit (OpCode = 0, PublicKey = pubC [32B], Nonce = nonceC [32B])

    alt Server Under Attack (Proof-of-Work Required)
        S-->>C: Control(ERROR, Reason = POW_REQUIRED)
        C->>S: Control(POW_REQUEST)
        S-->>C: ProofOfWorkChallenge (Challenge, Difficulty)
        Note over C: ProofOfWorkSolver.SolveChallenge
        C->>S: ProofOfWorkProof (Solution)
        C->>S: Retry SessionInit (pubC, nonceC)
    end

    S-->>C: SessionChallenge (OpCode = 6, PublicKey = pubS [32B], Nonce = nonceS [32B], Proof = serverProof [32B])

    opt Trust-On-First-Use (ServerPublicKey empty && AllowTofu == true)
        C->>S: Control(PUBLIC_KEY_REQUEST)
        S-->>C: SessionTofu (OpCode = 5, 32B Static X25519 ServerPublicKey)
    end

    Note over C: 1. sharedSecretEE = X25519.Agreement(privC, pubS)<br/>2. sharedSecretSE = X25519.Agreement(privC, pinnedServerStaticPub)<br/>3. masterSecret = HandshakeX25519.ComputeMasterSecret(EE, SE)<br/>4. Verify serverProof == ComputeServerProof(masterSecret, transcriptHash)<br/>5. Derive sessionKey = DeriveSessionKey(masterSecret, nonceC, nonceS, transcriptHash)
    C->>S: SessionProof (OpCode = 3, Proof = ComputeClientProof(masterSecret, transcriptHash))
    S-->>C: SessionEstablished (OpCode = 7, Proof = serverFinishProof, SessionToken)
    Note over C: Verify serverFinishProof -> State.Secret = sessionKey<br/>State.EncryptionEnabled = true, State.SessionToken = token<br/>Store the TOFU key in Options.ServerPublicKey (and persist it if PersistTofuKey)<br/>Zeroize secrets + NotifyReady()
```

## Security Modes & Protections

### 1. Pinned Identity vs. Trust-On-First-Use (TOFU)

| Configuration | Behavior |
| :--- | :--- |
| **`Options.ServerPublicKey` (`string?` hex) provided** | Parses the 32-byte pinned static X25519 server public key (`Bytes32.Parse`) and performs dual-ECDH (`sharedSecretEE` + `sharedSecretSE`) without sending `PUBLIC_KEY_REQUEST`. |
| **`ServerPublicKey` null/empty and `Options.AllowTofu == true` (default)** | After `SessionChallenge`, sends `Control(ControlType.PUBLIC_KEY_REQUEST)` and awaits `SessionTofu` (`OpCode = 5`). Once `SessionEstablished` is verified, it stores the hex key in `Options.ServerPublicKey` and, when `Options.PersistTofuKey == true`, persists it through `Options.TofuKeyPersister` if set, otherwise via `ConfigurationManager.Instance.UpdateValue<TransportOptions>` + `Flush()`. A handshake that fails pins nothing. |
| **`ServerPublicKey` null/empty and `Options.AllowTofu == false`** | Throws `NetworkException` before transmitting any packets. |

### 2. Automatic Proof-of-Work Solving (`POW_REQUIRED`)

When `ConnectionGuard` requires Proof-of-Work on the server, the server replies to `SessionInit` with `Control(ControlType.ERROR, ProtocolReason.POW_REQUIRED)`. `HandshakeAsync` handles this transparently:
1. Sends `Control(ControlType.POW_REQUEST)` and awaits `ProofOfWorkChallenge`.
2. Solves the Keccak-256 leading-zero-bit puzzle (`ProofOfWorkSolver.SolveChallenge(nonce, difficulty, timestampTicks, ct)`). The search is bounded by the same linked token as the handshake, so `Options.ConnectTimeoutMillis` also bounds the solve; a solve that runs out of time throws `TimeoutException`, and cancelling `ct` throws `OperationCanceledException`. The search runs on the thread that continues the handshake, not on a dedicated one.
3. Sends `ProofOfWorkProof` and automatically re-sends `SessionInit`.

### 3. Ephemeral Key Zeroization & Rollback

- `HandshakeAsync` enters negotiation on the `TransportSession` while running (pausing background keepalive pings) and wipes the ephemeral X25519 private key, the intermediate ECDH secrets and its copy of the session key when it ends, whether it succeeded or failed.
- Each handshake step uses `session.Options.ConnectTimeoutMillis` (`0` = no timeout) and throws `TimeoutException` when it runs out.
- `HandshakeAsync` calls `session.ResetSequenceCounters()` together with installing the new key, after the server proof is verified. A handshake that fails before that point leaves the previous session state resumable; one that fails later clears `State.Secret`, turns encryption off and restores the previous `Options.Algorithm`.
- `HandshakeAsync` reports progress through `DiagnosticsEvents.Handshake.*` (`Started`, `ProofOfWorkRequested`, `TofuTrusted`, `TofuPersisted`, `TofuNotPersisted`, `ProofInvalid`, `Completed`, `Failed`).

## Usage Example

```csharp
using System;
using Nalix.SDK.Options;
using Nalix.SDK.Transport;
using Nalix.SDK.Transport.Extensions;

TransportOptions options = new()
{
    Address = "127.0.0.1",
    Port = 57206,
    // Optional: Pin the server's 32-byte static X25519 public key in hex (disables TOFU)
    ServerPublicKey = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
    AllowTofu = false
};

using TcpSession session = new(options);
await session.ConnectAsync();
await session.HandshakeAsync();

Console.WriteLine($"Encrypted: {session.State.EncryptionEnabled}, Token: 0x{session.State.SessionToken:X16}");
```

## Related APIs

- [Resume Extensions](./resume-extensions.md)
- [Cipher Extensions](./cipher-extensions.md)
- [Transport Session](./transport-session.md)
- [Handshake Protocol (Server)](../security/handshake.md)
- [Transport Options](../options/sdk/transport-options.md)
