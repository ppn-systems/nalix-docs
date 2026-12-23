---
title: Nalix Binary Serialization Specification
description: This document defines the wire format used by the Nalix framework for packet serialization. It is intended for developers implementing Nalix SDKs in languages other than C# (e.g., Rust, Go, TypeScript).
section: Concepts
---

This document defines the wire format used by the Nalix framework for packet serialization. It is intended for developers implementing Nalix SDKs in languages other than C# (e.g., Rust, Go, TypeScript).

:::tip[Clients that already exist]
For TypeScript, Rust, C and every language that can call C, use [Nalix Native](../../guides/native-clients/index.md). Its generator [NxProto](../../guides/native-clients/nxproto.md) writes this format for you.
:::

---

## 1. Core Principles

- **Byte Order**: Always **Little-Endian** for all numeric types.
- **Alignment**: No padding or alignment is added between fields. Data is tightly packed. The exception is a struct or tuple that Nalix copies from memory, see [Value Tuples](#value-tuples).
- **Sentinel Values**:
  - `Null` is represented by `-1` (0xFFFFFFFF) in length prefixes.
  - `Empty` is represented by `0` (0x00000000).
- **Limits**: Default maximum length for strings/arrays is **1,048,576 bytes (1 MB)**.

---

## 2. Fixed-Size Primitives

All fixed-size primitives are written bit-for-bit using their standard representation.

| Type | Bytes | Description |
| :--- | :--- | :--- |
| `bool` | 1 | `0x00` = false, `0x01` = true. |
| `byte` / `sbyte` | 1 | 8-bit unsigned/signed integer. |
| `short` / `ushort` | 2 | 16-bit signed/unsigned integer. |
| `int` / `uint` | 4 | 32-bit signed/unsigned integer. |
| `long` / `ulong` | 8 | 64-bit signed/unsigned integer. |
| `float` | 4 | 32-bit floating point (IEEE 754). |
| `double` | 8 | 64-bit floating point (IEEE 754). |
| `char` | 2 | UTF-16 code unit. |
| `Snowflake` | 8 | 64-bit unique identifier (Decomposed from ulong). |
| `Enum` | Varies | Underlying integral type (e.g., `int32`, `byte`). |

### Special 16-Byte Primitives

| Type | Bytes | Layout |
| :--- | :--- | :--- |
| `Guid` | 16 | .NET internal: `[Data1:int32][Data2:int16][Data3:int16][Data4:8 bytes]`. |
| `decimal` | 16 | Four 32-bit integers: `[lo][mid][hi][flags]`. |
| `DateTimeOffset` | 16 | `[UtcTicks:int64][OffsetMinutes:int16][Zeros:6 bytes]`. |

---

## 3. Specialized Primitives

### Value Tuples

`ValueTuple<T1, T2, ...>` and C# Tuples `(a, b)` have no header or metadata. The format depends on their elements:

- **At least one element is not unmanaged**, such as `(int, string)`: `[Element 0][Element 1]...[Element N]`
- **All elements are unmanaged**, such as `(int, bool, int)`: the memory of the tuple as .NET lays it out, which can move larger elements to the front and adds padding. `(1, true, 2)` is 12 bytes: `1`, `2`, `true` and 3 bytes of padding.

For contracts shared with other languages, prefer a struct with `[GenerateFormatter]`: its members are written one by one without padding.

### Memory<`T`> and ReadOnlyMemory<`T`>

Only unmanaged element types are supported for direct memory serialization.

- **Format**: `[Count:int32][RawBytes...]`
- **Optimization**: This is a direct "blit" of the memory buffer.

### Date and Time

Times are counted in **ticks** of 100 ns. For `DateTime`, they start at 0001-01-01.

| Type | Bytes | Description |
| :--- | :--- | :--- |
| `DateTime` | 8 | Ticks in the lower 62 bits, `Kind` in the upper two: `0` unspecified, `1` UTC, `2` local. |
| `TimeSpan` | 8 | Duration in ticks. |
| `DateOnly` | 4 | Days since epoch (Int32). |
| `TimeOnly` | 8 | Ticks since midnight (Int64). |

---

## 4. Strings and Blobs

Encoded as a length-prefixed UTF-8 sequence.

| Field | Type | Description |
| :--- | :--- | :--- |
| **Length** | `int32` | UTF-8 byte count. `-1` for null, `0` for empty. |
| **Bytes** | `byte[]` | Raw UTF-8 payload. |

---

## 5. Nullable Mechanics

Nalix uses a **1-byte presence flag** to handle optional data for types that don't have built-in sentinel values.

### Nullable Value Types (`T?`)

- **Format**: `[Presence:byte][Value:T]`
  - `0x00`: Null.
  - `0x01`: Present (followed by the data for `T`).

### Nullable Reference Types (Class Fields)

When a class member is another class with `[GenerateFormatter]` (e.g., `public MyClass Item { get; set; }`):

- **Format**: `[ObjectData...]`, the members of the object without a presence flag.
- `null` cannot be written: serialization throws. Always assign an instance.

---

## 6. Collections

### Standard Layout

Arrays, Lists, HashSets, Stacks, and Queues follow a uniform pattern:

- **Format**: `[Count:int32][Element 0][Element 1]...`
- **Ordering**:
  - `Stack<T>`: Top to Bottom (Enumeration order).
  - `Queue<T>`: FIFO order.

### Performance Optimization: Blitting

If the element type `T` is **Unmanaged** or an **Enum**, Nalix uses a "Fast-Path" blit:

- The entire array/list is written as a single memory block after the `Count`.

### Dictionaries

- **Format**: `[Count:int32][Key 0][Value 0][Key 1][Value 1]...`

---

## 7. Complex Type Layout

### Member Order

The source generator writes members in the same order for every `SerializeLayout`. A parser must reproduce it:

1. **Headers**: Members with `[SerializeHeader(Order)]`, by `Order` ascending. In a packet this is the 6-byte header.
2. **Ordered members**: Members with `[SerializeOrder(Order)]`, by `Order` ascending.
3. **Remaining members**: Public and internal members without an order, in declaration order, base classes first.

Members with `[SerializeIgnore]` are left out. Members are never sorted by size.

### Explicit Layout (`SerializeLayout.Explicit`)

The order on the wire is the one above. What this layout adds is the analyzer warning `NALIX013` for a member without `[SerializeOrder]`, so the order does not depend on where a member is declared.

---

## 8. Implementation Guide for SDK Developers

| Language | Recommendation |
| :--- | :--- |
| **Rust** | Use `zerocopy` for primitives and `std::io::Cursor` for streams. |
| **Go** | Use `encoding/binary.LittleEndian`. |
| **C++** | Use `memcpy` for blittable collections after ensuring `Endianness` conversion. |
| **JS/TS** | Use `DataView` or `Buffer` for manual slicing. |
