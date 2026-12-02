<p align="center">
  <img src="./assets/banner.svg" alt="hooktape banner" width="100%" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/hooktape"><img src="https://img.shields.io/npm/v/hooktape.svg" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/hooktape"><img src="https://img.shields.io/npm/dm/hooktape.svg" alt="npm downloads" /></a>
  <a href="https://github.com/musbabaff/hooktape/actions/workflows/ci.yml"><img src="https://github.com/musbabaff/hooktape/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg" alt="Node >= 20" />
  <img src="https://img.shields.io/badge/dependencies-0-success.svg" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6.svg" alt="TypeScript Strict" />
</p>

**hooktape** is a zero-dependency local webhook studio, cryptographic signature generator, inspector, and deterministic replay CLI for modern backends.

> **Try it in your browser (100% local WebCrypto):** [musbabaff.github.io/hooktape](https://musbabaff.github.io/hooktape/)

Stop fighting broken HMAC headers, expired tunnels, or paid webhook proxy quotas just to test a `payment_intent.succeeded` handler locally.

---

## Why hooktape?

| Capability | `hooktape` | `ngrok` / Tunnels | `stripe-cli` | Manual `curl` |
| :--- | :---: | :---: | :---: | :---: |
| Works 100% offline & local | Yes | No | No | Yes |
| Real cryptographic signatures across 12 providers | Yes | No | Stripe only | Manual |
| Built-in live Web Inspector UI (`/_studio`) | Yes | Paid tiers | No | No |
| Record webhooks to git-friendly JSON tapes | Yes | No | No | No |
| Deterministic replay & re-signing with new secrets | Yes | Limited | No | No |
| Structural JSON & header diff between captures | Yes | No | No | No |
| Zero runtime dependencies & programmatic SDK | Yes | Binary | Binary | No |

---

## Built-in Providers (Spec-Accurate Signatures)

| Provider ID | Signature Header | Algorithm | Built-in Sample Events |
| :--- | :--- | :--- | :--- |
| `stripe` | `Stripe-Signature` | `HMAC-SHA256(t.payload)` | `payment_intent.succeeded`, `checkout.session.completed`, `customer.subscription.deleted`, `invoice.payment_failed` |
| `github` | `X-Hub-Signature-256` | `HMAC-SHA256(payload)` | `push`, `pull_request`, `issues`, `release` |
| `shopify` | `X-Shopify-Hmac-Sha256` | `Base64(HMAC-SHA256(payload))` | `orders/create`, `orders/paid`, `app/uninstalled` |
| `slack` | `X-Slack-Signature` | `HMAC-SHA256(v0:ts:payload)` | `app_mention`, `url_verification` |
| `linear` | `Linear-Signature` | `HMAC-SHA256(payload)` | `Issue.create`, `Comment.create` |
| `standard-webhooks` | `webhook-signature` | `v1,Base64(HMAC-SHA256(id.ts.payload))` | `event.created` |
| `clerk` | `svix-signature` | Standard Webhooks (`svix-*`) | `user.created`, `session.created` |
| `resend` | `svix-signature` | Standard Webhooks (`svix-*`) | `email.delivered`, `email.bounced` |
| `lemonsqueezy` | `X-Signature` | `HMAC-SHA256(payload)` | `order_created`, `subscription_created` |
| `paddle` | `Paddle-Signature` | `HMAC-SHA256(ts:payload)` | `transaction.completed`, `subscription.activated` |
| `twilio` | `X-Twilio-Signature` | `Base64(HMAC-SHA1(url + sortedParams))` | `sms.received` |
| `iyzico` | `X-IYZ-SIGNATURE-V3` | `HMAC-SHA256(v3 composite key)` | `API_AUTH`, `CHECKOUT_FORM_AUTH` |

Need another provider? Adding one takes **~50 lines in a single file** — see [Adding a Provider](#adding-a-new-provider-5-minute-pr).

---

## Quick Start

```bash
# Install globally or use directly with npx
npm install -D hooktape

# 1. Start the local Webhook Studio (Web UI at http://127.0.0.1:4040/_studio)
npx hooktape studio \
  --port 4040 \
  --forward http://localhost:3000/api/webhooks/stripe \
  --provider stripe \
  --secret whsec_test_123 \
  --tape .hooktape/dev.tape.json

# 2. Send a genuinely signed Stripe webhook
npx hooktape send stripe http://127.0.0.1:4040/webhooks/stripe \
  --event payment_intent.succeeded \
  --secret whsec_test_123

# 3. Replay recorded webhooks to your local handler (even re-signed with a fresh timestamp)
npx hooktape replay .hooktape/dev.tape.json http://localhost:3000/api/webhooks/stripe \
  --resign stripe \
  --secret whsec_test_123
```

---

## Architecture

```mermaid
flowchart LR
    CLI["hooktape send / External Provider"] -->|Signed HTTP POST| Studio["hooktape studio (:4040)"]
    Studio -->|Verify Signature| Verify["12 Provider Verifiers"]
    Studio -->|Append JSON| Tape[".hooktape/*.tape.json"]
    Studio -->|Live SSE Stream| UI["Built-in Web UI (/_studio)"]
    Studio -->|Optional Forward| App["Your Local App (:3000)"]
    Tape -->|hooktape replay| App
```

---

## CLI Reference

```bash
hooktape studio [--port 4040] [--forward <url>] [--tape <file>] [--provider <id> --secret <key>]
hooktape send <provider> <url> [--event <name>] [--secret <key>] [--payload <file|json>] [--dry-run] [--json]
hooktape verify <provider> --secret <key> --payload <file|json> --header "Stripe-Signature: ..." [--tolerance 300]
hooktape replay <tape.json> <targetUrl> [--index <n>] [--resign <provider> --secret <key>] [--delay <ms>]
hooktape diff <tapeA.json> <tapeB.json> [--index-a 0] [--index-b 0]
hooktape providers [providerId] [--json]
hooktape init [--force]
```

---

## Programmatic SDK (Vitest / Node Test Integration)

Use `hooktape` inside automated backend integration tests to hit your real webhook routes with valid cryptographic signatures:

```ts
import { buildSignedWebhook, verifyWebhook, startStudio } from "hooktape";

// Generate a real signed Stripe request for integration tests
const req = buildSignedWebhook({
  providerId: "stripe",
  url: "http://localhost:3000/api/webhooks/stripe",
  event: "checkout.session.completed",
  secret: process.env.STRIPE_WEBHOOK_SECRET!,
});

await fetch("http://localhost:3000/api/webhooks/stripe", {
  method: "POST",
  headers: req.headers,
  body: req.payload,
});

// Or verify incoming webhooks in your own handler
const check = verifyWebhook({
  providerId: "github",
  payload: rawBody,
  secret: process.env.GITHUB_WEBHOOK_SECRET!,
  headers: incomingHeaders,
});
if (!check.valid) throw new Error(check.reason);
```

---

## Adding a New Provider (5-Minute PR)

`hooktape` is built for community contributions. Every provider is a single self-contained file under `src/providers/`:

1. Copy `src/providers/linear.ts` to `src/providers/<your-provider>.ts`.
2. Implement `sign()`, `verify()`, and 1–3 realistic `events`.
3. Register it in `src/providers/index.ts` and add header auto-detection in `detectProviderFromHeaders()`.
4. Run `pnpm verify` — the provider test suite automatically runs sign, verify, tamper-rejection, and wrong-secret tests against every registered provider!

See [CONTRIBUTING.md](./CONTRIBUTING.md) and our [`good first issue`](https://github.com/musbabaff/hooktape/labels/good%20first%20issue) queue.

---

## License

MIT © [musbabaff](https://github.com/musbabaff)
