---
title: Monitoring with n12d
description: n12d is the official dashboard for Nalix servers. It runs in the browser at n12d.ppnsys.com and shows live metrics, history and problems of a running server over its encrypted WebSocket.
section: Guides
---

**n12d** is the official dashboard for Nalix servers. It runs in the browser and reads live measurements straight from the server process, over the encrypted WebSocket the server already speaks. There is no agent, HTTP endpoint or metrics database to install.

- **Open the dashboard:** [n12d.ppnsys.com](https://n12d.ppnsys.com)
- **Source code:** [github.com/ppn-systems/n12d](https://github.com/ppn-systems/n12d) (Apache 2.0)

![n12d overview with CPU, memory, allocation, connections and traffic on one time axis](/assets/n12d/overview.png)

## What you get

- **Live reports** for the process, dispatch, tasks, buffers, connections, sessions, rate limiters, listeners and more. Click a number to see its chart.
- **A health verdict.** Lasting overload, recurring errors and leaks are detected in the browser and summed up in one line.
- **Your own limits.** Set how high or low a metric may go and for how long; a breach becomes part of the verdict.
- **Notifications** about critical problems or a lost connection while the dashboard is open in the background.
- **History.** Browse the days the server recorded and export them to Excel, CSV or JSON.
- **English and Vietnamese**, light and dark, installable as an app on desktop and phone.

## How it connects

```mermaid
sequenceDiagram
    participant B as n12d (browser)
    participant S as Nalix server + Nalix.Observability

    B->>S: WebSocket connect and Nalix handshake
    B->>S: ObservabilityAccess (access key)
    S-->>B: OBSERVER permission
    loop every sample
        B->>S: RuntimeObservation request
        S-->>B: JSON reports (encrypted)
    end
```

The access key only opens reports: it raises the connection to `PermissionLevel.OBSERVER` and to nothing above it.

## 1. Add the extension to the server

`Nalix.Observability` is not a NuGet package. Download `Nalix.Observability.zip` from the [Nalix releases](https://github.com/ppn-systems/nalix/releases), using the same version as your other Nalix packages, and reference the two assemblies in it:

```xml
<ItemGroup>
  <Reference Include="Nalix.Observability" HintPath="libs/Nalix.Observability.dll" />
  <Reference Include="Nalix.Observability.Contracts" HintPath="libs/Nalix.Observability.Contracts.dll" />
</ItemGroup>
```

Then enable it, together with secure connections and a WebSocket listener:

```csharp
using Nalix.Hosting;
using Nalix.Hosting.Protocols;
using Nalix.Observability;

await using NetworkApplication app = NetworkApplication.CreateBuilder()
    .UseSecureConnections()
    .UseObservability()
    .MapWebSocket<DefaultProtocol>()
        .OnPort(57207)
        .WithPath("/ws/")
        .Bind()
    .Build();

await app.RunAsync();
```

`UseSecureConnections()` is required, because the dashboard performs the Nalix handshake and every observability packet is encrypted.

## 2. Get the access key

If `observability.private` does not exist in the server's configuration directory, `UseObservability()` creates it with a random key of 64 hexadecimal characters. To keep the file elsewhere, pass its path: `UseObservability("/etc/myapp/observability.private")`.

:::warning[Treat the key like a password]
Anyone with the key can read the reports of the server. Do not commit the file or put the key in a client application. After five wrong keys, a connection is refused further attempts.
:::

## 3. Connect

Open [n12d.ppnsys.com](https://n12d.ppnsys.com) and enter the host, port, WebSocket path and access key.

| Server | Host and port | Secure (`wss://`) |
| :--- | :--- | :--- |
| On your own machine | `localhost`, `57207` | Off |
| Public, behind a TLS proxy | your domain, `443` | On |

The dashboard is served over HTTPS, and browsers block plain `ws://` from an HTTPS page to any host other than your own machine. Nalix does not terminate TLS itself, so put a proxy in front of a remote server: see [Reverse Proxy & TLS](./reverse-proxy-tls.md).

If you set `AllowedOrigins` on the WebSocket listener, add the origin of the dashboard, or the server refuses the connection:

```ini
[NetworkWebSocket]
AllowedOrigins = https://example.com,https://n12d.ppnsys.com
```

## History

`UseObservability()` also records numeric metrics to disk, so that the dashboard can show past days.

![n12d history view with average and maximum of the recorded metrics](/assets/n12d/history.png)

| Option | Default | Description |
| :--- | :--- | :--- |
| `HistoryEnabled` | `true` | `false` keeps live reports only. |
| `HistoryInterval` | 10 seconds | Time between two samples, at least one second. |
| `HistoryRetentionDays` | `7` | Days kept, today included; older files are deleted. |
| `HistoryDirectory` | `observability-history` in the data directory | Where the daily files are written. |
| `HistoryTargets` | process, connections, dispatch, sessions | The subsystems that are recorded. |

```csharp
builder.UseObservability(options =>
{
    options.HistoryInterval = TimeSpan.FromSeconds(5);
    options.HistoryRetentionDays = 14;
});
```

## Troubleshooting

- **The server cannot be reached:** check host, port and path, and that `wss://` is on for a remote server and off for a local one without TLS.
- **The key is rejected:** compare it with `observability.private` on the server. If the file exists but holds no valid key, the server uses a random key that is not written anywhere; fix or delete the file and restart.
- **The browser is refused although the address is right:** check `AllowedOrigins`.

## Recommended Next Pages

- [Production Checklist](./production-checklist.md)
- [Reverse Proxy & TLS](./reverse-proxy-tls.md)
- [WebSocket Options](../../api/options/network/websocket-options.md)
- [Securing Your Server](../securing-your-server.md)
