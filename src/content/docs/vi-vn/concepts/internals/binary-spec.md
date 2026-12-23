---
title: Đặc tả tuần tự hóa nhị phân của Nalix
description: Tài liệu này định nghĩa định dạng wire được framework Nalix dùng để tuần tự hóa gói tin. Nó dành cho các nhà phát triển triển khai SDK Nalix bằng ngôn ngữ khác C# (ví dụ Rust, Go, TypeScript).
section: Concepts
---

Tài liệu này định nghĩa định dạng wire được framework Nalix dùng để tuần tự hóa gói tin. Nó dành cho các nhà phát triển triển khai SDK Nalix bằng ngôn ngữ khác C# (ví dụ Rust, Go, TypeScript).

:::tip[Các client đã có sẵn]
Với TypeScript, Rust, C và mọi ngôn ngữ gọi được C, hãy dùng [Nalix Native](../../guides/native-clients/index.md). Trình sinh mã [NxProto](../../guides/native-clients/nxproto.md) của nó ghi định dạng này thay bạn.
:::

---

## 1. Nguyên tắc cốt lõi

- **Thứ tự byte**: Luôn dùng **Little-Endian** cho mọi kiểu số.
- **Căn lề**: Không có padding hay căn lề giữa các trường. Dữ liệu được đóng gói sát nhau. Ngoại lệ là struct hoặc tuple mà Nalix sao chép thẳng từ bộ nhớ, xem [Value Tuple](#value-tuple).
- **Giá trị sentinel**:
  - `Null` được biểu diễn bằng `-1` (0xFFFFFFFF) trong các tiền tố độ dài.
  - `Empty` được biểu diễn bằng `0` (0x00000000).
- **Giới hạn**: Độ dài tối đa mặc định cho chuỗi/mảng là **1,048,576 byte (1 MB)**.

---

## 2. Kiểu nguyên thủy có kích thước cố định

Mọi kiểu nguyên thủy có kích thước cố định đều được ghi đúng từng bit theo biểu diễn chuẩn của chúng.

| Kiểu | Byte | Mô tả |
| :--- | :--- | :--- |
| `bool` | 1 | `0x00` = false, `0x01` = true. |
| `byte` / `sbyte` | 1 | Số nguyên 8-bit không dấu/có dấu. |
| `short` / `ushort` | 2 | Số nguyên 16-bit có dấu/không dấu. |
| `int` / `uint` | 4 | Số nguyên 32-bit có dấu/không dấu. |
| `long` / `ulong` | 8 | Số nguyên 64-bit có dấu/không dấu. |
| `float` | 4 | Số thực dấu phẩy động 32-bit (IEEE 754). |
| `double` | 8 | Số thực dấu phẩy động 64-bit (IEEE 754). |
| `char` | 2 | Đơn vị mã UTF-16. |
| `Snowflake` | 8 | Định danh duy nhất 64-bit (tách từ ulong). |
| `Enum` | Tùy loại | Kiểu số nguyên nền (ví dụ `int32`, `byte`). |

### Kiểu nguyên thủy 16 byte đặc biệt

| Kiểu | Byte | Bố cục |
| :--- | :--- | :--- |
| `Guid` | 16 | Nội bộ .NET: `[Data1:int32][Data2:int16][Data3:int16][Data4:8 bytes]`. |
| `decimal` | 16 | Bốn số nguyên 32-bit: `[lo][mid][hi][flags]`. |
| `DateTimeOffset` | 16 | `[UtcTicks:int64][OffsetMinutes:int16][Zeros:6 bytes]`. |

---

## 3. Kiểu chuyên biệt

### Value Tuple

`ValueTuple<T1, T2, ...>` và tuple C# `(a, b)` không có header hay metadata. Định dạng phụ thuộc vào các phần tử:

- **Có ít nhất một phần tử không phải unmanaged**, như `(int, string)`: `[Element 0][Element 1]...[Element N]`
- **Mọi phần tử đều unmanaged**, như `(int, bool, int)`: vùng nhớ của tuple đúng như .NET sắp đặt, có thể đưa phần tử lớn hơn lên trước và thêm byte đệm. `(1, true, 2)` chiếm 12 byte: `1`, `2`, `true` và 3 byte đệm.

Với contract dùng chung với ngôn ngữ khác, nên dùng struct có `[GenerateFormatter]`: các thành viên được ghi lần lượt, không có byte đệm.

### Memory<`T`> và ReadOnlyMemory<`T`>

Chỉ hỗ trợ các kiểu phần tử unmanaged cho tuần tự hóa bộ nhớ trực tiếp.

- **Định dạng**: `[Count:int32][RawBytes...]`
- **Tối ưu**: Đây là phép "blit" trực tiếp của vùng đệm bộ nhớ.

### Ngày và giờ

Thời gian được đếm bằng **tick**, mỗi tick 100 ns. Với `DateTime`, mốc bắt đầu là 0001-01-01.

| Kiểu | Byte | Mô tả |
| :--- | :--- | :--- |
| `DateTime` | 8 | Số tick ở 62 bit thấp, `Kind` ở hai bit cao: `0` không xác định, `1` UTC, `2` giờ địa phương. |
| `TimeSpan` | 8 | Khoảng thời gian tính bằng tick. |
| `DateOnly` | 4 | Số ngày kể từ epoch (Int32). |
| `TimeOnly` | 8 | Số tick kể từ nửa đêm (Int64). |

---

## 4. Chuỗi và blob

Được mã hóa thành chuỗi UTF-8 có tiền tố độ dài.

| Trường | Kiểu | Mô tả |
| :--- | :--- | :--- |
| **Length** | `int32` | Số byte UTF-8. `-1` cho null, `0` cho chuỗi rỗng. |
| **Bytes** | `byte[]` | Phần payload UTF-8 thô. |

---

## 5. Cơ chế nullable

Nalix dùng **cờ hiện diện 1 byte** để xử lý dữ liệu tùy chọn cho các kiểu không có giá trị sentinel sẵn có.

### Kiểu giá trị nullable (`T?`)

- **Định dạng**: `[Presence:byte][Value:T]`
  - `0x00`: Null.
  - `0x01`: Có giá trị (theo sau là dữ liệu của `T`).

### Kiểu tham chiếu nullable (trường của lớp)

Khi một thành viên của lớp là một lớp khác có `[GenerateFormatter]` (ví dụ `public MyClass Item { get; set; }`):

- **Định dạng**: `[ObjectData...]`, tức các thành viên của đối tượng, không có cờ hiện diện.
- Không ghi được `null`: việc tuần tự hóa sẽ ném ngoại lệ. Luôn gán một instance.

---

## 6. Collection

### Bố cục chuẩn

Array, List, HashSet, Stack và Queue đều theo một mẫu thống nhất:

- **Định dạng**: `[Count:int32][Element 0][Element 1]...`
- **Thứ tự**:
  - `Stack<T>`: Từ đỉnh xuống đáy (theo thứ tự duyệt).
  - `Queue<T>`: Thứ tự FIFO.

### Tối ưu hiệu năng: Blitting

Nếu kiểu phần tử `T` là **Unmanaged** hoặc **Enum**, Nalix dùng đường "Fast-Path" (blit):

- Toàn bộ mảng/list được ghi thành một khối bộ nhớ duy nhất sau `Count`.

### Dictionary

- **Định dạng**: `[Count:int32][Key 0][Value 0][Key 1][Value 1]...`

---

## 7. Bố cục kiểu phức tạp

### Thứ tự thành viên

Trình sinh mã ghi các thành viên theo cùng một thứ tự với mọi `SerializeLayout`. Parser phải tái tạo đúng thứ tự này:

1. **Header**: Các thành viên có `[SerializeHeader(Order)]`, theo `Order` tăng dần. Trong gói tin, đây là header 6 byte.
2. **Thành viên có thứ tự**: Các thành viên có `[SerializeOrder(Order)]`, theo `Order` tăng dần.
3. **Thành viên còn lại**: Các thành viên public và internal không có thứ tự, theo thứ tự khai báo, lớp cơ sở trước.

Thành viên có `[SerializeIgnore]` bị bỏ qua. Các thành viên không bao giờ được sắp theo kích thước.

### Bố cục tường minh (`SerializeLayout.Explicit`)

Thứ tự trên đường truyền vẫn là thứ tự ở trên. Bố cục này chỉ thêm cảnh báo analyzer `NALIX013` cho thành viên thiếu `[SerializeOrder]`, để thứ tự không phụ thuộc vào chỗ khai báo.

---

## 8. Hướng dẫn triển khai cho nhà phát triển SDK

| Ngôn ngữ | Khuyến nghị |
| :--- | :--- |
| **Rust** | Dùng `zerocopy` cho các kiểu nguyên thủy và `std::io::Cursor` cho stream. |
| **Go** | Dùng `encoding/binary.LittleEndian`. |
| **C++** | Dùng `memcpy` cho các collection blittable sau khi đảm bảo chuyển đổi `Endianness`. |
| **JS/TS** | Dùng `DataView` hoặc `Buffer` để cắt lát thủ công. |
