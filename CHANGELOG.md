# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-02

### Added
- 12 specification-accurate webhook providers (`stripe`, `github`, `shopify`, `slack`, `linear`, `standard-webhooks`, `clerk`, `resend`, `lemonsqueezy`, `paddle`, `twilio`, `iyzico`).
- Local Webhook Studio (`hooktape studio`) with live SSE dark-mode Web Inspector UI at `/_studio`, optional forwarding, signature verification, and tape recording.
- `hooktape send`, `hooktape verify`, `hooktape replay` (including re-signing with fresh timestamps), `hooktape diff`, `hooktape providers`, and `hooktape init` CLI commands.
- Zero-dependency TypeScript programmatic SDK with runtime `registerProvider()` extensibility.
