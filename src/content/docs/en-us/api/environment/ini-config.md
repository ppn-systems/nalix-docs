---
title: IniConfig
description: Low-level .ini reader and writer in Nalix.Environment with typed getters, NALIX_<SECTION>_<KEY> environment overrides, in-memory writes, and atomic flushing.
section: API Reference
package: Nalix.Environment
---

**Namespace:** `Nalix.Environment.Configuration.Binding`  
**Assembly:** `Nalix.Environment`

`IniConfig` (`public sealed class IniConfig : IDisposable`) is the low-level `.ini` reader/writer behind [Configuration](./configuration.md). `ConfigurationManager` and the code emitted by `ConfigurationGenerator` use it; most applications bind options classes instead and never touch it directly. The type is marked `[EditorBrowsable(EditorBrowsableState.Never)]`, so it does not appear in IntelliSense.

## Source Mapping

- `src/Nalix.Environment/Configuration/Binding/IniConfig.cs`
- `src/Nalix.Environment/Configuration/Binding/IniDocument.cs`
- `src/Nalix.Environment/Configuration/Binding/IniFile.cs`
- `src/Nalix.Environment/Configuration/Binding/IniFormat.cs`
- `src/Nalix.Environment/Configuration/Binding/IniValueConverter.cs`

## Quick Reference

| Member | Signature | Description |
| :--- | :--- | :--- |
| `IniConfig(string)` | `public IniConfig(string path)` | Resolves `path` to a full path and loads the file if it exists. |
| `ExistsFile` | `public bool ExistsFile { get; }` | `true` if the file exists on disk (checked on every access). |
| `FilePath` | `public string FilePath { get; }` | Absolute path of the `.ini` file. |
| `Reload` | `public void Reload()` | Re-reads the file, discarding in-memory changes. |
| `WriteValue` | `public void WriteValue(string section, string key, object value)` | Sets a value in memory and marks the instance dirty. |
| `WriteComment` | `public void WriteComment(string section, string? key, string? comment)` | Registers a comment for a section or key, written on the next flush. |
| `GetString` | `public string GetString(string section, string key)` | Raw string value; honors the environment override. |
| `GetBool`, `GetInt32`, ... | `public T? GetXxx(string section, string key)` | Typed getters returning a nullable value. |
| `GetEnum<TEnum>` | `public TEnum? GetEnum<TEnum>(string section, string key) where TEnum : struct, Enum` | Enum getter (name or numeric value). |
| `Flush` | `public void Flush()` | Writes pending changes to disk when dirty. |
| `Dispose` | `public void Dispose()` | Disposes the internal lock. |

## Constructor

```csharp
public IniConfig(string path)
```

Line references on this page point to `IniConfig.cs` unless another file is named before them.

`path` is converted with `Path.GetFullPath` (L95). If the file exists, it is loaded immediately (L126-L129). A missing file is not an error: the instance starts empty and the file is created by the first successful `Flush`.

| Condition | Exception | Source |
| :--- | :--- | :--- |
| `path` is `null` | `ArgumentNullException` | L81-L84 |
| `path` is empty or whitespace | `ArgumentException` | L86-L89 |
| `Path.GetFullPath` rejects the path, or it is not a supported format or contains invalid characters | `ArgumentException` | L95-L115 |

The initial load is retried up to 3 times on `IOException`, with a `100 ms` then `200 ms` delay (L677-L702). The final `IOException` is rethrown.

Loading throws an `IOException` ("Error reading configuration file") when a section contains the same key twice, because the underlying `InvalidDataException` is wrapped (`IniFormat.cs` L124-L129, `IniFile.cs` L66-L68).

## Properties

- `ExistsFile` returns `File.Exists(_path)` (L61). It is evaluated on each access, not cached.
- `FilePath` returns the absolute path resolved by the constructor (L66).

## File format

`Load` (L711-L748, `IniFormat.cs` L50-L143) parses the file as UTF-8 with these rules:

- Lines starting with `;` are comments. Consecutive comment lines directly above a section or key are attached to it (`IniFormat.cs` L75-L92, L99-L104, L133-L138). A blank line discards pending comments (`IniFormat.cs` L68-L72), and separator lines made only of dashes are skipped (`IniFormat.cs` L78-L83).
- `[Name]` starts a section (`IniFormat.cs` L95-L113). Keys before any section belong to the empty-named section.
- `key = value` splits on the first `=`; both sides are trimmed (`IniFormat.cs` L116-L122). `key =` is a key with an empty value; a line without `=` or with an empty key is ignored (`IniFormat.cs` L116-L119).
- One pair of double quotes around the value is removed on read (`IniFormat.cs` L310). On write, a value that starts or ends with whitespace, or is itself wrapped in double quotes, is written inside double quotes so that it reads back unchanged (`IniFormat.cs` L291-L303).

## Reading values

### `GetString`

```csharp
public string GetString(string section, string key)
```

Returns the stored string, or `string.Empty` when the section or key does not exist (L362-L366). `section` and `key` throw `ArgumentNullException` when `null` and `ArgumentException` when empty or whitespace (L337-L348).

Before any file lookup, `GetString` checks the environment (L350-L354).

### Environment override

An environment variable named `NALIX_<SECTION>_<KEY>` takes precedence over the file. The name is built as `$"NALIX_{section}_{key}"` and uppercased with `ToUpperInvariant()` (L350). If the variable is set (even to an empty string, since the check is `is not null`), its value is returned and the file is not consulted (L351-L354).

| Section | Key | Environment variable |
| :--- | :--- | :--- |
| `NetworkSocket` | `Port` | `NALIX_NETWORKSOCKET_PORT` |
| `Transport` | `Backlog` | `NALIX_TRANSPORT_BACKLOG` |

:::note[Name building]
Only uppercasing is applied (L350); the section and key are inserted as written, so a space or other special character in either appears in the variable name.
:::

All typed getters read through `GetString`, so the override applies to them as well. The exception is a value already cached by a previous typed read (see [Caching](#caching)): the cache is checked before `GetString` (for example L615-L633), so an environment variable set after the first successful read does not take effect until the cache entry is dropped.

### Typed getters

Every typed getter has the shape `public T? GetXxx(string section, string key)`.

| Getter | Return type | Parsing | Source |
| :--- | :--- | :--- | :--- |
| `GetChar` | `char?` | Value of exactly one character | L382-L388 |
| `GetBool` | `bool?` | `true`/`1`/`yes` and `false`/`0`/`no` (case-insensitive) | L398 |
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
| `GetEnum<TEnum>` | `TEnum?` | Name (case-insensitive), then numeric value | L579-L582 |

The parsers are in `IniValueConverter.cs` (L57-L157). Every numeric, date and time getter uses the invariant culture.

### Missing or invalid keys

| Situation | Result |
| :--- | :--- |
| Key or section missing (`GetString`) | `string.Empty` (L366) |
| Key missing or empty (typed getter) | `null` |
| Value is the text `null` (any case) | `null` (L626-L629) |
| Value cannot be parsed (any typed getter) | `null` |

Typed getters never throw for a missing or malformed value. Only `GetString` validates its arguments (see above).

:::warning[GetBool and invalid text]
`GetBool` returns `null` for an unrecognized value such as `maybe` or `on` (`IniValueConverter.cs` L57-L78), the same result as for a missing key. Read the text with `GetString` if you need to tell a typo from a missing key.
:::

### Caching

Successfully parsed values are cached under `section:key:typeSuffix` (L605-L608, `AddToCache` at L631). Values that are missing or cannot be parsed are not cached. A typed getter checks the file for external changes before it uses a cached value (L640). When the cache reaches `2048` entries it is cleared entirely (L29, L659-L662). The cache is cleared by `Reload` / file reload (L738) and the entries for a key are removed by `WriteValue` (L210-L234).

## Writing values

### `WriteValue`

```csharp
public void WriteValue(string section, string key, object value)
```

Sets `[section]` / `key` in memory only; call `Flush` to persist it.

- `section`, `key` and `value` must not be `null` (`ArgumentNullException`, L156-L158).
- `section` must not contain `\r`, `\n`, `[` or `]`; `key` must not contain `\r`, `\n` or `=` (`ArgumentException`, L161-L171).
- If the stored string is already equal to the new one, nothing changes and the instance is not marked dirty (L203-L206).
- Otherwise the value is stored, cached typed values for that key are evicted, and the instance is marked dirty (L208-L236).
- The value is converted to text with the invariant culture for `float`/`double` (`"R"`), `decimal` (`"G"`), `DateTime` (`"O"`) and every other `IFormattable` type, and with `ToString()` for everything else. Carriage returns are removed and newlines become spaces to prevent INI injection (`IniValueConverter.cs` L29-L50).

### `WriteComment`

```csharp
public void WriteComment(string section, string? key, string? comment)
```

Registers a comment above a section header (`key` is `null` or empty) or above a key.

- A `null` or whitespace `comment` returns immediately (L274-L277). A `null` `section` throws `ArgumentNullException` (L279).
- The comment is only recorded if the key does not already exist with a non-empty value and no comment is registered yet for that target (L293-L311). Section-level comments are recorded when none exists.
- Multi-line comments are supported with embedded `\n` (`IniFormat.cs` L255-L282).
- Comments live in memory and are written on the next flush. When a file is loaded, comments above sections and keys are read back (`IniFormat.cs` L99-L104, L133-L138), but the `Reload`/load path replaces any comments registered in memory (L732-L736).
- On write, a key comment is prefixed with the key name (`; Port: text`) (`IniFormat.cs` L248-L275), and a section comment is framed by separator lines of `-` characters (`IniFormat.cs` L174-L179).

## Reload and external changes

```csharp
public void Reload()
```

`Reload()` calls the internal `Load` (L140). It parses the whole file first, then replaces the section data and the registered comments, clears the value cache (L726-L738) and resets the dirty flag (L742). If the file cannot be read or parsed, the data from the last successful load stays in place. Unsaved `WriteValue` / `WriteComment` changes are discarded. If the file does not exist, `Reload` returns without changing anything (L713-L716).

Exceptions: `FileNotFoundException` becomes `IOException`, `UnauthorizedAccessException` is rethrown with a message that includes the path, and other non-fatal errors (including duplicate keys) are wrapped in `IOException` (`IniFile.cs` L53-L69).

`GetString`, the typed getters, `WriteValue` and `WriteComment` also call `CheckFileChanges` (L357, L640, L177, L289). When the file's last write time (UTC) is newer than the time of the last read or flush, the file is reloaded automatically (L764-L768); `IOException` while checking or reloading (including a duplicate key) is ignored and the data in memory is used (L770-L773). Your own `Flush` updates the stored timestamp so it does not trigger a reload (L796).

## `Flush`

```csharp
public void Flush()
```

If the instance is dirty, `WriteFile` writes the whole file; otherwise nothing happens (L588-L594).

`WriteFile` (L784-L803, `IniFile.cs` L80-L187):

1. Creates the target directory if it does not exist (`IniFile.cs` L87-L106).
2. Writes all sections to a uniquely named temporary file `<path>.<guid>.tmp` as UTF-8 (`IniFile.cs` L111-L120). Keys inside a section are padded so the `=` signs line up, and the format is `key = value` (`IniFormat.cs` L190-L221).
3. Replaces the target with `File.Replace`, or `File.Move` when the file is missing, retrying up to 5 times on `IOException` with a delay that starts at 15 ms and doubles (`IniFile.cs` L123-L154).
4. Records the new last write time and clears the dirty flag (L796-L797).
5. Deletes the temporary file if the write was not committed (`IniFile.cs` L172-L186).

Failures surface as `UnauthorizedAccessException` ("Access denied when writing configuration file"), `IOException` (path too long, or I/O error), or `InvalidOperationException` when the directory cannot be determined (`IniFile.cs` L88-L93, L160-L171).

## `Dispose`

```csharp
public void Dispose()
```

`Dispose` disposes the internal `ReaderWriterLockSlim` only (L806). It does not flush: call `Flush` before disposing if you have pending writes. Do not use the instance after disposal.

## Thread safety

`IniConfig` guards its data with a `ReaderWriterLockSlim` created with `LockRecursionPolicy.NoRecursion` (L36, L123):

- Reads of section data and of the cache take the read lock (L359, L642).
- `WriteValue` and `WriteComment` take an upgradeable read lock and upgrade to a write lock for mutations (L173-L197, L286-L301).
- `Load`, `WriteFile` and cache inserts take the write lock (L718, L786, L656).
- The dirty flag is `volatile` (L44).

Individual calls are therefore safe from multiple threads. A sequence of calls (for example `WriteValue` followed by `Flush`) is not atomic, and the lock is per instance and in-process: it does not coordinate separate processes beyond the temp-file replacement described above.

## Example

```csharp
using Nalix.Environment.Configuration.Binding;

using IniConfig ini = new("config/server.ini");

// Defaults and documentation, only registered for keys that do not exist yet.
ini.WriteComment("Server", null, "Server settings");
ini.WriteComment("Server", "Port", "Listen port (1..65535)");
ini.WriteValue("Server", "Port", 57206);
ini.WriteValue("Server", "Timeout", TimeSpan.FromSeconds(30));
ini.WriteValue("Server", "EnableTls", true);
ini.Flush();

// Typed reads: nullable results, so supply your own fallback.
ushort port = ini.GetUInt16("Server", "Port") ?? 57206;
TimeSpan timeout = ini.GetTimeSpan("Server", "Timeout") ?? TimeSpan.FromSeconds(10);
bool tls = ini.GetBool("Server", "EnableTls") ?? false;
string name = ini.GetString("Server", "Name");   // string.Empty when missing

// A deployment can override the value without editing the file:
//   NALIX_SERVER_PORT=60000
```

## Related APIs

- [Configuration](./configuration.md)
- [Directories](./directories.md)
- [Configuration Generator](../analyzers/autogen/configuration-generator.md)
