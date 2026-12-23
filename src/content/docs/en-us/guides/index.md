---
title: Guides Overview
description: These guides walk through real, runnable samples — start with the one closest to what you're building.
section: Guides
---

These guides walk through real, runnable samples — start with the one closest to what you're building.

## Start here

- [Build a Chat Room](./build-a-chat-room.md) — broadcast messages to every connected client
- [Securing Your Server](./securing-your-server.md) — enable encryption and run TCP, UDP, and WebSocket together
- [Blazor WebAssembly (WASM) Guide](./blazor-wasm.md) — connect browser clients over WebSocket with `WebSocketSession`

## Application logic

- [Implementing Packet Handlers](./application/packet-handlers.md) — writing business logic and managing opcodes
- [Middleware Usage Guide](./application/middleware-usage.md) — enforcing policy across handlers

## Networking

- [Client Session Guide](./networking/connecting-clients.md) — connecting TCP/UDP sessions with `Nalix.SDK`
- [UDP Server Guide](./networking/datagram-server.md) — building low-latency datagram services
- [TCP Patterns Guide](./networking/tcp-patterns.md) — request/response and manual listener wiring
- [UDP Security Guide](./networking/datagram-security.md) — secure session handover for UDP
- [Idle Timeout Configuration](./networking/idle-timeout-configuration.md) — tuning connection timeouts

## Clients outside .NET

- [Overview](./native-clients/index.md) — choosing a client and preparing the server
- [NxProto](./native-clients/nxproto.md) — generating packet code from your C# contracts
- [TypeScript Client](./native-clients/typescript.md) — web pages and Node.js
- [Rust Client](./native-clients/rust.md) — TCP and WebSocket from Rust
- [C Library](./native-clients/c.md) — C, C++ and every language that can call C

## Extensibility

- [Custom Middleware Guide](./extensibility/custom-middleware.md) — building your own pipeline components
- [Custom Metadata Providers](./extensibility/metadata-providers.md) — using attributes to drive custom behavior
- [Custom Packet Router](./extensibility/custom-packet-router.md) — routing packets outside the default dispatcher
- [Custom Serialization Provider](./extensibility/serialization-providers.md) — registering custom formatters

## Getting started references

- [Server Blueprint](./getting-started/server-blueprint.md) — a standard startup sequence and starting-point template

## Deployment & operations

- [Production Checklist](./deployment/production-checklist.md) — a release gate before you ship, with a worked example
- [Reverse Proxy & TLS Termination](./deployment/reverse-proxy-tls.md) — HAProxy, Nginx, Cloudflare, and PROXY Protocol v2 configuration
- [Monitoring with n12d](./deployment/n12d-dashboard.md) — the official dashboard for a running server
- [Troubleshooting Guide](./deployment/troubleshooting.md) — common issues and where to look first
