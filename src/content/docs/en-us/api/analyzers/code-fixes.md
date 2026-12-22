---
title: Nalix.Analyzers Code Fixes
description: Reference for all 17 Roslyn CodeFixProvider implementations in Nalix.Analyzers.CodeFixes and the 21 active diagnostic rules they resolve automatically.
section: API Reference
package: Nalix.Analyzers
---

`Nalix.Analyzers.CodeFixes` provides **17 Roslyn `CodeFixProvider` classes** that automate common mechanical fixes for **21 active diagnostic IDs** (plus retired `NALIX031`) emitted by `Nalix.Analyzers`.

## Source Mapping

All providers live under `analyzers/Nalix.Analyzers.CodeFixes/`:

| Provider Class | Fixed Diagnostics | Code Fix Action Title | Transformation |
| --- | --- | --- | --- |
| `PacketOpcodeCodeFixProvider` | `NALIX002` | `Add [PacketOpcode(...)]` | Adds `[PacketOpcode(...)]` to a handler method inside a `[PacketHandler]` controller, using the first opcode from `0x0100` upward that no controller in the namespace uses. Fix All gives each handler its own opcode. |
| `PacketHandlerCodeFixProvider` | `NALIX008` | `Add [PacketHandler]` | Adds `[PacketHandler]` to the containing controller class. |
| `PacketRegistryDeserializerCodeFixProvider` | `NALIX009` | `Add Deserialize(ReadOnlySpan<byte>)` | Adds `public static new ClassName Deserialize(ReadOnlySpan<byte> buffer) => PacketBase<ClassName>.Deserialize(buffer);`. |
| `PacketSelfTypeCodeFixProvider` | `NALIX010`, `NALIX011` | `Fix PacketBase<TSelf> to use containing type` / `Fix IPacketDeserializer<T> to use containing type` | Replaces the wrong generic type argument in `PacketBase<TSelf>` or `IPacketDeserializer<T>` with the containing class name. |
| `PacketDeserializeCodeFixProvider` | `NALIX012`, `NALIX052` | `Add Deserialize(ReadOnlySpan<byte>)` | For `NALIX012`, adds `public static new ClassName Deserialize(ReadOnlySpan<byte> buffer) => PacketBase<ClassName>.Deserialize(buffer);`. For `NALIX052`, adds the overload without `new` and with a body that throws `NotImplementedException` for you to fill in. |
| `SerializeOrderMissingCodeFixProvider` | `NALIX013` | `Add [SerializeIgnore]` / `Add [SerializeOrder(next)]` | Offers two actions: adds `[SerializeIgnore]`, or adds `[SerializeOrder(...)]` with the lowest order that the type and its base types do not use. |
| `DuplicateSerializeOrderCodeFixProvider` | `NALIX014` | `Assign next available SerializeOrder` | Updates the duplicate `[SerializeOrder]` argument to the lowest unused order. Fix All keeps the first member that holds an order and moves only the later ones. |
| `SerializationConflictCodeFixProvider` | `NALIX015` | `Remove [SerializeOrder(...)]` | Removes `[SerializeOrder]` and keeps `[SerializeIgnore]` when both are present on the same member. |
| `ResetForPoolCodeFixProvider` | `NALIX020` | `Add base.ResetForPool()` | Inserts `base.ResetForPool();` as the first statement of the `ResetForPool()` override (converting expression-bodied methods to block bodies if needed). |
| `ConfigurationIgnoreCodeFixProvider` | `NALIX023`, `NALIX024` | `Add [ConfiguredIgnore]` / `Make setter public` | Adds `[ConfiguredIgnore]` to unsupported (`NALIX023`) or non-bindable (`NALIX024`) properties on `ConfigurationLoader` subclasses. For `NALIX024`, the second action makes the setter public (turning `init` into `set`) or adds a public setter. |
| `MiddlewareCodeFixProvider` | `NALIX030`, `NALIX032` | `Add [MiddlewareOrder(0)]` (`NALIX030`) / `Remove AlwaysExecute = true` (`NALIX032`) | Adds `[MiddlewareOrder(0)]` to a middleware class (`NALIX030`) or removes `AlwaysExecute = true` on `MiddlewareStage.Inbound` (`NALIX032`, plus retired `NALIX031`). |
| `DispatchLoopCountCodeFixProvider` | `NALIX047` | `Clamp dispatch loop count to supported range` | Clamps out-of-range integer literals passed to `WithDispatchLoopCount(...)` into the valid `1..64` range (`< 1` becomes `1`, `> 64` becomes `64`). |
| `RedundantPacketCastCodeFixProvider` | `NALIX055` | `Remove redundant cast` | Replaces `(MyPacket)context.Packet` with `context.Packet`. |
| `NullMiddlewareCodeFixProvider` | `NALIX056` | `Remove null middleware registration` | Removes the `.WithMiddleware(null)` / `.WithErrorHandlingMiddleware(null)` invocation and keeps the rest of the fluent builder chain. |
| `RequestOptionsConsistencyCodeFixProvider` | `NALIX057` | `Set RetryCount to 0` | Resolves infinite-timeout + retry conflicts (`NALIX057`) by setting `RetryCount = 0`. |
| `GenericPacketHandlerCodeFixProvider` | `NALIX058` | `Remove [PacketOpcode] from generic method` | Removes `[PacketOpcode]` from generic methods that cannot be bound as packet handlers. |
| `HandlerPermissionCodeFixProvider` | `NALIX111` | `Add [PacketPermission(PermissionLevel.USER)]` | Adds `[PacketPermission(PermissionLevel.USER)]` to a handler method that has none; use a lower or higher level when the handler needs it. |

## When Diagnostics Do Not Have a Code Fix

Diagnostics that require an explicit architectural or security decision intentionally do not provide an automated code fix:

- **Duplicate opcodes (`NALIX001`, `NALIX036`, `NALIX068`, `NALIX106`) and reserved opcodes (`NALIX035`)**: Opcode numbers are wire-protocol contracts shared between client and server; picking a random opcode automatically would break wire compatibility.
- **Handler signature & scope violations (`NALIX003`, `NALIX067`, `NALIX076`)**: Require deciding whether to resolve a service via `[FromScope]` or copy data before offloading work.
- **RPC contract & resource rules (`NALIX039`, `NALIX075`, `NALIX100`–`NALIX104`, `NALIX107`)**: Require choosing the right RPC return/parameter contract, removing `readonly` from `[Inject]` fields, or resetting mutable fields in `ResetForPool()`.

## Related APIs

- [Analyzers Overview](./index.md)
- [Diagnostic Codes](./diagnostic-codes.md)
- [Source Generators](./autogen/index.md)
- [Serialization Attributes](../abstractions/serialization-attributes.md)
