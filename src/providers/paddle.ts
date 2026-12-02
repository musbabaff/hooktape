import {
  checkTimestampTolerance,
  getHeader,
  hmacHex,
  nowUnixSeconds,
  randomId,
  safeEqual,
} from "../crypto.js";
import type { WebhookProvider } from "../types.js";

export const paddleProvider: WebhookProvider = {
  id: "paddle",
  displayName: "Paddle Billing",
  docsUrl: "https://developer.paddle.com/webhooks/signature-verification",
  signatureHeader: "Paddle-Signature",
  defaultSecretHint: "pdl_ntfset_test_secret",
  defaultContentType: "application/json",
  events: [
    {
      name: "transaction.completed",
      description: "Occurs when a transaction is marked as completed.",
      payload: {
        event_id: "evt_01hooktape_paddle",
        event_type: "transaction.completed",
        occurred_at: "2026-01-01T12:00:00.000Z",
        data: {
          id: "txn_01hooktape",
          status: "completed",
          currency_code: "USD",
          details: { totals: { grand_total: "4900" } },
        },
      },
    },
    {
      name: "subscription.activated",
      description: "Occurs when a subscription becomes active.",
      payload: {
        event_id: "evt_02hooktape_paddle",
        event_type: "subscription.activated",
        occurred_at: "2026-01-01T12:00:00.000Z",
        data: { id: "sub_01hooktape", status: "active" },
      },
    },
  ],
  sign({ payload, secret, timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("pdl");
    const h1 = hmacHex("sha256", secret, `${ts}:${payload}`);
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/json",
        "Paddle-Signature": `ts=${ts};h1=${h1}`,
      },
    };
  },
  verify({ payload, secret, headers, toleranceSeconds = 300, now }) {
    const header = getHeader(headers, "paddle-signature");
    if (!header) {
      return { valid: false, reason: "Missing Paddle-Signature header" };
    }
    let tsStr: string | undefined;
    const h1Sigs: string[] = [];
    for (const part of header.split(";")) {
      const [key, val] = part.trim().split("=");
      if (key === "ts") tsStr = val;
      if (key === "h1" && val) h1Sigs.push(val);
    }
    if (!tsStr || h1Sigs.length === 0) {
      return { valid: false, reason: "Malformed Paddle-Signature header (expected ts=...;h1=...)" };
    }
    const ts = Number(tsStr);
    const tsErr = checkTimestampTolerance(ts, nowUnixSeconds(now), toleranceSeconds);
    if (tsErr) {
      return { valid: false, reason: tsErr, timestamp: ts, scheme: "h1" };
    }
    const expected = hmacHex("sha256", secret, `${ts}:${payload}`);
    const matched = h1Sigs.some((sig) => safeEqual(sig, expected));
    return matched
      ? { valid: true, timestamp: ts, scheme: "h1" }
      : { valid: false, reason: "Paddle h1 signature mismatch", timestamp: ts, scheme: "h1" };
  },
};
