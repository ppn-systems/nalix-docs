---
title: IniConfig
description: Bộ đọc và ghi .ini cấp thấp trong Nalix.Environment với các getter có kiểu, ghi đè qua biến môi trường NALIX_<SECTION>_<KEY>, ghi trong bộ nhớ và flush nguyên tử.
section: API Reference
package: Nalix.Environment
---

**Namespace:** `Nalix.Environment.Configuration.Binding`  
**Assembly:** `Nalix.Environment`

`IniConfig` (`public sealed class IniConfig : IDisposable`) là bộ đọc/ghi `.ini` cấp thấp đứng sau [Configuration](./configuration.md). `ConfigurationManager` và mã do `ConfigurationGenerator` sinh ra đều dùng nó; hầu hết ứng dụng chỉ bind các lớp tùy chọn và không bao giờ dùng trực tiếp. Kiểu này được đánh dấu `[EditorBrowsable(EditorBrowsableState.Never)]`, nên không xuất hiện trong IntelliSense.

## Source Mapping

- `src/Nalix.Environment/Configuration/Binding/IniConfig.cs`
- `src/Nalix.Environment/Configuration/Binding/IniDocument.cs`
- `src/Nalix.Environment/Configuration/Binding/IniFile.cs`
- `src/Nalix.Environment/Configuration/Binding/IniFormat.cs`
- `src/Nalix.Environment/Configuration/Binding/IniValueConverter.cs`

## Quick Reference

| Thành viên | Chữ ký | Mô tả |
| :--- | :--- | :--- |
| `IniConfig(string)` | `public IniConfig(string path)` | Chuyển `path` thành đường dẫn đầy đủ và nạp tệp nếu tệp tồn tại. |
| `ExistsFile` | `public bool ExistsFile { get; }` | `true` nếu tệp tồn tại trên đĩa (kiểm tra ở mỗi lần truy cập). |
| `FilePath` | `public string FilePath { get; }` | Đường dẫn tuyệt đối của tệp `.ini`. |
| `Reload` | `public void Reload()` | Đọc lại tệp, bỏ các thay đổi trong bộ nhớ. |
| `WriteValue` | `public void WriteValue(string section, string key, object value)` | Đặt một giá trị trong bộ nhớ và đánh dấu instance là đã thay đổi. |
| `WriteComment` | `public void WriteComment(string section, string? key, string? comment)` | Đăng ký chú thích cho một section hoặc key, được ghi ở lần flush kế tiếp. |
| `GetString` | `public string GetString(string section, string key)` | Giá trị chuỗi thô; tôn trọng giá trị ghi đè từ môi trường. |
| `GetBool`, `GetInt32`, ... | `public T? GetXxx(string section, string key)` | Các getter có kiểu, trả về giá trị nullable. |
| `GetEnum<TEnum>` | `public TEnum? GetEnum<TEnum>(string section, string key) where TEnum : struct, Enum` | Getter cho enum (theo tên hoặc giá trị số). |
| `Flush` | `public void Flush()` | Ghi các thay đổi đang chờ xuống đĩa khi có thay đổi. |
| `Dispose` | `public void Dispose()` | Giải phóng khóa nội bộ. |

## Constructor

```csharp
public IniConfig(string path)
```

Các tham chiếu dòng trên trang này trỏ tới `IniConfig.cs`, trừ khi có tên file khác đứng trước.

`path` được chuyển đổi bằng `Path.GetFullPath` (L95). Nếu tệp tồn tại, nó được nạp ngay lập tức (L126-L129). Tệp không tồn tại không phải là lỗi: instance bắt đầu rỗng và tệp được tạo ở lần `Flush` thành công đầu tiên.

| Điều kiện | Ngoại lệ | Nguồn |
| :--- | :--- | :--- |
| `path` là `null` | `ArgumentNullException` | L81-L84 |
| `path` rỗng hoặc chỉ gồm khoảng trắng | `ArgumentException` | L86-L89 |
| `Path.GetFullPath` từ chối đường dẫn, hoặc đường dẫn có định dạng không được hỗ trợ hoặc chứa ký tự không hợp lệ | `ArgumentException` | L95-L115 |

Lần nạp đầu tiên được thử lại tối đa 3 lần khi gặp `IOException`, với độ trễ `100 ms` rồi `200 ms` (L677-L702). `IOException` cuối cùng được ném lại.

Việc nạp ném `IOException` ("Error reading configuration file") khi một section chứa cùng một key hai lần, vì `InvalidDataException` bên dưới được bọc lại (`IniFormat.cs` L124-L129, `IniFile.cs` L66-L68).

## Properties

- `ExistsFile` trả về `File.Exists(_path)` (L61). Giá trị được tính ở mỗi lần truy cập, không được lưu đệm.
- `FilePath` trả về đường dẫn tuyệt đối do constructor xác định (L66).

## File format

`Load` (L711-L748, `IniFormat.cs` L50-L143) phân tích tệp theo UTF-8 với các quy tắc sau:

- Các dòng bắt đầu bằng `;` là chú thích. Các dòng chú thích liên tiếp ngay phía trên một section hoặc key được gắn vào nó (`IniFormat.cs` L75-L92, L99-L104, L133-L138). Một dòng trống sẽ loại bỏ các chú thích đang chờ (`IniFormat.cs` L68-L72), và các dòng phân cách chỉ gồm dấu gạch ngang bị bỏ qua (`IniFormat.cs` L78-L83).
- `[Name]` bắt đầu một section (`IniFormat.cs` L95-L113). Các key đứng trước mọi section thuộc về section có tên rỗng.
- `key = value` tách ở dấu `=` đầu tiên; cả hai vế đều được cắt khoảng trắng (`IniFormat.cs` L116-L122). `key =` là một key có giá trị rỗng; dòng không có `=` hoặc có key rỗng bị bỏ qua (`IniFormat.cs` L116-L119).
- Một cặp dấu ngoặc kép bao quanh giá trị được bỏ khi đọc (`IniFormat.cs` L310). Khi ghi, giá trị bắt đầu hoặc kết thúc bằng khoảng trắng, hoặc bản thân nó đã nằm trong dấu ngoặc kép, được ghi bên trong dấu ngoặc kép để đọc lại không thay đổi (`IniFormat.cs` L291-L303).

## Reading values

### `GetString`

```csharp
public string GetString(string section, string key)
```

Trả về chuỗi đã lưu, hoặc `string.Empty` khi section hoặc key không tồn tại (L362-L366). `section` và `key` ném `ArgumentNullException` khi là `null` và `ArgumentException` khi rỗng hoặc chỉ gồm khoảng trắng (L337-L348).

Trước khi tra cứu tệp, `GetString` kiểm tra môi trường (L350-L354).

### Environment override

Một biến môi trường có tên `NALIX_<SECTION>_<KEY>` được ưu tiên hơn tệp. Tên được tạo bằng `$"NALIX_{section}_{key}"` và chuyển thành chữ hoa bằng `ToUpperInvariant()` (L350). Nếu biến được đặt (kể cả là chuỗi rỗng, vì phép kiểm tra là `is not null`), giá trị của nó được trả về và tệp không được tra cứu (L351-L354).

| Section | Key | Biến môi trường |
| :--- | :--- | :--- |
| `NetworkSocket` | `Port` | `NALIX_NETWORKSOCKET_PORT` |
| `Transport` | `Backlog` | `NALIX_TRANSPORT_BACKLOG` |

:::note[Cách tạo tên]
Chỉ có phép chuyển chữ hoa được áp dụng (L350); section và key được chèn đúng như đã viết, nên khoảng trắng hoặc ký tự đặc biệt trong một trong hai sẽ xuất hiện trong tên biến.
:::

Mọi getter có kiểu đều đọc qua `GetString`, nên giá trị ghi đè cũng áp dụng cho chúng. Ngoại lệ là giá trị đã được lưu đệm bởi một lần đọc có kiểu trước đó (xem [Caching](#caching)): bộ đệm được kiểm tra trước `GetString` (ví dụ L615-L633), nên biến môi trường được đặt sau lần đọc thành công đầu tiên sẽ không có hiệu lực cho đến khi mục trong bộ đệm bị loại bỏ.

### Typed getters

Mọi getter có kiểu đều có dạng `public T? GetXxx(string section, string key)`.

| Getter | Kiểu trả về | Phân tích | Nguồn |
| :--- | :--- | :--- | :--- |
| `GetChar` | `char?` | Giá trị gồm đúng một ký tự | L382-L388 |
| `GetBool` | `bool?` | `true`/`1`/`yes` và `false`/`0`/`no` (không phân biệt hoa thường) | L398 |
| `GetByte` | `byte?` | `NumberStyles.Integer`, invariant culture | L422 |
| `GetSByte` | `sbyte?` | `NumberStyles.Integer`, invariant culture | L434 |
| `GetInt16` / `GetUInt16` | `short?` / `ushort?` | `NumberStyles.Integer`, invariant culture | L446, L458 |
| `GetInt32` / `GetUInt32` | `int?` / `uint?` | `NumberStyles.Integer`, invariant culture | L470, L482 |
| `GetInt64` / `GetUInt64` | `long?` / `ulong?` | `NumberStyles.Integer`, invariant culture | L494, L506 |
| `GetSingle` | `float?` | `NumberStyles.Float`, invariant culture | L518 |
| `GetDouble` | `double?` | `NumberStyles.Float`, invariant culture | L530 |
| `GetDecimal` | `decimal?` | `NumberStyles.Number`, invariant culture | L410 |
| `GetDateTime` | `DateTime?` | `DateTime.TryParse`, invariant culture, `DateTimeStyles.RoundtripKind` | L542 |
| `GetTimeSpan` | `TimeSpan?` | `TimeSpan.TryParse`, invariant culture | L554 |
| `GetGuid` | `Guid?` | `Guid.TryParse` | L566 |
| `GetEnum<TEnum>` | `TEnum?` | Tên (không phân biệt hoa thường), sau đó đến giá trị số | L579-L582 |

Các bộ phân tích nằm trong `IniValueConverter.cs` (L57-L157). Mọi getter số, ngày và giờ đều dùng invariant culture.

### Missing or invalid keys

| Tình huống | Kết quả |
| :--- | :--- |
| Thiếu key hoặc section (`GetString`) | `string.Empty` (L366) |
| Thiếu key hoặc key rỗng (getter có kiểu) | `null` |
| Giá trị là văn bản `null` (mọi kiểu chữ) | `null` (L626-L629) |
| Không phân tích được giá trị (mọi getter có kiểu) | `null` |

Các getter có kiểu không bao giờ ném ngoại lệ vì giá trị bị thiếu hoặc sai định dạng. Chỉ `GetString` kiểm tra tham số của nó (xem phần trên).

:::warning[GetBool và văn bản không hợp lệ]
`GetBool` trả về `null` cho một giá trị không nhận diện được như `maybe` hoặc `on` (`IniValueConverter.cs` L57-L78), giống như khi thiếu key. Hãy đọc văn bản bằng `GetString` nếu bạn cần phân biệt lỗi gõ với key bị thiếu.
:::

### Caching

Các giá trị phân tích thành công được lưu đệm dưới khóa `section:key:typeSuffix` (L605-L608, `AddToCache` tại L631). Giá trị bị thiếu hoặc không phân tích được thì không được lưu đệm. Getter có kiểu kiểm tra thay đổi bên ngoài của tệp trước khi dùng giá trị đã lưu đệm (L640). Khi bộ đệm đạt `2048` mục, nó bị xóa toàn bộ (L29, L659-L662). Bộ đệm bị xóa bởi `Reload` / nạp lại tệp (L738) và các mục của một key bị loại bỏ bởi `WriteValue` (L210-L234).

## Writing values

### `WriteValue`

```csharp
public void WriteValue(string section, string key, object value)
```

Đặt `[section]` / `key` chỉ trong bộ nhớ; hãy gọi `Flush` để lưu lại.

- `section`, `key` và `value` không được là `null` (`ArgumentNullException`, L156-L158).
- `section` không được chứa `\r`, `\n`, `[` hoặc `]`; `key` không được chứa `\r`, `\n` hoặc `=` (`ArgumentException`, L161-L171).
- Nếu chuỗi đã lưu đã bằng chuỗi mới, không có gì thay đổi và instance không được đánh dấu là đã thay đổi (L203-L206).
- Ngược lại, giá trị được lưu, các giá trị có kiểu đã lưu đệm của key đó bị loại bỏ, và instance được đánh dấu là đã thay đổi (L208-L236).
- Giá trị được chuyển thành văn bản bằng invariant culture cho `float`/`double` (`"R"`), `decimal` (`"G"`), `DateTime` (`"O"`) và mọi kiểu `IFormattable` khác, và bằng `ToString()` cho mọi kiểu khác. Ký tự carriage return bị xóa và ký tự xuống dòng được đổi thành khoảng trắng để ngăn INI injection (`IniValueConverter.cs` L29-L50).

### `WriteComment`

```csharp
public void WriteComment(string section, string? key, string? comment)
```

Đăng ký một chú thích phía trên tiêu đề section (`key` là `null` hoặc rỗng) hoặc phía trên một key.

- `comment` là `null` hoặc chỉ gồm khoảng trắng sẽ trả về ngay lập tức (L274-L277). `section` là `null` ném `ArgumentNullException` (L279).
- Chú thích chỉ được ghi nhận nếu key chưa tồn tại với giá trị không rỗng và chưa có chú thích nào được đăng ký cho đối tượng đó (L293-L311). Chú thích cấp section được ghi nhận khi chưa có chú thích nào.
- Chú thích nhiều dòng được hỗ trợ bằng `\n` nhúng trong chuỗi (`IniFormat.cs` L255-L282).
- Chú thích nằm trong bộ nhớ và được ghi ở lần flush kế tiếp. Khi một tệp được nạp, các chú thích phía trên section và key được đọc lại (`IniFormat.cs` L99-L104, L133-L138), nhưng đường nạp `Reload`/load thay thế mọi chú thích đã đăng ký trong bộ nhớ (L732-L736).
- Khi ghi, chú thích của key được thêm tên key làm tiền tố (`; Port: text`) (`IniFormat.cs` L248-L275), và chú thích của section được bao bởi các dòng phân cách gồm ký tự `-` (`IniFormat.cs` L174-L179).

## Reload and external changes

```csharp
public void Reload()
```

`Reload()` gọi `Load` nội bộ (L140). Nó phân tích toàn bộ tệp trước, sau đó thay dữ liệu section và các chú thích đã đăng ký, xóa bộ đệm giá trị (L726-L738) và đặt lại cờ thay đổi (L742). Nếu không đọc hoặc phân tích được tệp, dữ liệu của lần nạp thành công gần nhất được giữ nguyên. Các thay đổi `WriteValue` / `WriteComment` chưa lưu sẽ bị bỏ. Nếu tệp không tồn tại, `Reload` trả về mà không thay đổi gì (L713-L716).

Ngoại lệ: `FileNotFoundException` trở thành `IOException`, `UnauthorizedAccessException` được ném lại với thông báo có chứa đường dẫn, và các lỗi không nghiêm trọng khác (kể cả key trùng lặp) được bọc trong `IOException` (`IniFile.cs` L53-L69).

`GetString`, các getter có kiểu, `WriteValue` và `WriteComment` cũng gọi `CheckFileChanges` (L357, L640, L177, L289). Khi thời điểm ghi cuối của tệp (UTC) mới hơn thời điểm của lần đọc hoặc flush gần nhất, tệp được nạp lại tự động (L764-L768); `IOException` trong lúc kiểm tra hoặc nạp lại (kể cả key trùng lặp) bị bỏ qua và dữ liệu trong bộ nhớ được sử dụng (L770-L773). `Flush` của chính bạn cập nhật mốc thời gian đã lưu để không kích hoạt nạp lại (L796).

## `Flush`

```csharp
public void Flush()
```

Nếu instance có thay đổi, `WriteFile` ghi toàn bộ tệp; nếu không thì không có gì xảy ra (L588-L594).

`WriteFile` (L784-L803, `IniFile.cs` L80-L187):

1. Tạo thư mục đích nếu nó chưa tồn tại (`IniFile.cs` L87-L106).
2. Ghi tất cả section vào một tệp tạm có tên duy nhất `<path>.<guid>.tmp` theo UTF-8 (`IniFile.cs` L111-L120). Các key trong một section được đệm để các dấu `=` thẳng hàng, và định dạng là `key = value` (`IniFormat.cs` L190-L221).
3. Thay thế đích bằng `File.Replace`, hoặc `File.Move` khi tệp chưa có, thử lại tối đa 5 lần khi gặp `IOException` với độ trễ bắt đầu ở 15 ms và nhân đôi mỗi lần (`IniFile.cs` L123-L154).
4. Ghi lại thời điểm ghi cuối mới và xóa cờ thay đổi (L796-L797).
5. Xóa tệp tạm nếu việc ghi chưa được xác nhận (`IniFile.cs` L172-L186).

Lỗi xuất hiện dưới dạng `UnauthorizedAccessException` ("Access denied when writing configuration file"), `IOException` (đường dẫn quá dài, hoặc lỗi I/O), hoặc `InvalidOperationException` khi không xác định được thư mục (`IniFile.cs` L88-L93, L160-L171).

## `Dispose`

```csharp
public void Dispose()
```

`Dispose` chỉ giải phóng `ReaderWriterLockSlim` nội bộ (L806). Nó không flush: hãy gọi `Flush` trước khi dispose nếu bạn còn các thay đổi ghi đang chờ. Không dùng instance sau khi đã dispose.

## Thread safety

`IniConfig` bảo vệ dữ liệu của nó bằng một `ReaderWriterLockSlim` được tạo với `LockRecursionPolicy.NoRecursion` (L36, L123):

- Việc đọc dữ liệu section và bộ đệm lấy khóa đọc (L359, L642).
- `WriteValue` và `WriteComment` lấy khóa đọc có thể nâng cấp và nâng lên khóa ghi để thay đổi dữ liệu (L173-L197, L286-L301).
- `Load`, `WriteFile` và việc chèn vào bộ đệm lấy khóa ghi (L718, L786, L656).
- Cờ thay đổi là `volatile` (L44).

Do đó từng lời gọi riêng lẻ là an toàn khi dùng từ nhiều luồng. Một chuỗi lời gọi (ví dụ `WriteValue` rồi đến `Flush`) không mang tính nguyên tử, và khóa này theo từng instance và trong cùng tiến trình: nó không điều phối giữa các tiến trình riêng biệt ngoài việc thay thế tệp tạm đã mô tả ở trên.

## Example

```csharp
using Nalix.Environment.Configuration.Binding;

using IniConfig ini = new("config/server.ini");

// Giá trị mặc định và tài liệu, chỉ được đăng ký cho các khóa chưa tồn tại.
ini.WriteComment("Server", null, "Server settings");
ini.WriteComment("Server", "Port", "Listen port (1..65535)");
ini.WriteValue("Server", "Port", 57206);
ini.WriteValue("Server", "Timeout", TimeSpan.FromSeconds(30));
ini.WriteValue("Server", "EnableTls", true);
ini.Flush();

// Đọc theo kiểu: kết quả nullable, nên hãy tự cung cấp giá trị dự phòng.
ushort port = ini.GetUInt16("Server", "Port") ?? 57206;
TimeSpan timeout = ini.GetTimeSpan("Server", "Timeout") ?? TimeSpan.FromSeconds(10);
bool tls = ini.GetBool("Server", "EnableTls") ?? false;
string name = ini.GetString("Server", "Name");   // string.Empty khi thiếu

// Một bản triển khai có thể ghi đè giá trị mà không cần sửa tệp:
//   NALIX_SERVER_PORT=60000
```

## Related APIs

- [Configuration](./configuration.md)
- [Directories](./directories.md)
- [Configuration Generator](../analyzers/autogen/configuration-generator.md)
