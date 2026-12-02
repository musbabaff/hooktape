import {
  checkTimestampTolerance,
  getHeader,
  hmacHex,
  nowUnixSeconds,
  randomId,
  safeEqual,
} from "../crypto.js";
import type { WebhookProvider } from "../types.js";

export const stripeProvider: WebhookProvider = {
  id: "stripe",
  displayName: "Stripe",
  docsUrl: "https://docs.stripe.com/webhooks/signatures",
  signatureHeader: "Stripe-Signature",
  defaultSecretHint: "whsec_test_...",
  defaultContentType: "application/json",
  events: [
    {
      name: "payment_intent.succeeded",
      description: "Fired when a PaymentIntent has successfully completed payment.",
      payload: {
        id: "evt_3Q9Hooktape0001",
        object: "event",
        api_version: "2024-11-20.acacia",
        created: 1735689600,
        livemode: false,
        type: "payment_intent.succeeded",
        data: {
          object: {
            id: "pi_3Q9Hooktape0001",
            object: "payment_intent",
            amount: 4900,
            amount_received: 4900,
            currency: "usd",
            status: "succeeded",
            metadata: { order_id: "ord_1001" },
          },
        },
      },
    },
    {
      name: "checkout.session.completed",
      description: "Fired when a Checkout Session has been successfully completed.",
      payload: {
        id: "evt_3Q9Hooktape0002",
        object: "event",
        api_version: "2024-11-20.acacia",
        created: 1735689600,
        livemode: false,
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_test_hooktape0002",
            object: "checkout.session",
            amount_total: 9900,
            currency: "usd",
            customer_email: "dev@example.com",
            mode: "subscription",
            payment_status: "paid",
            status: "complete",
          },
        },
      },
    },
    {
      name: "customer.subscription.deleted",
      description: "Fired when a customer's subscription ends.",
      payload: {
        id: "evt_3Q9Hooktape0003",
        object: "event",
        api_version: "2024-11-20.acacia",
        created: 1735689600,
        livemode: false,
        type: "customer.subscription.deleted",
        data: {
          object: {
            id: "sub_hooktape0003",
            object: "subscription",
            customer: "cus_hooktape0001",
            status: "canceled",
            cancel_at_period_end: false,
          },
        },
      },
    },
    {
      name: "invoice.payment_failed",
      description: "Fired when an invoice payment attempt fails.",
      payload: {
        id: "evt_3Q9Hooktape0004",
        object: "event",
        api_version: "2024-11-20.acacia",
        created: 1735689600,
        livemode: false,
        type: "invoice.payment_failed",
        data: {
          object: {
            id: "in_hooktape0004",
            object: "invoice",
            amount_due: 2900,
            attempt_count: 1,
            currency: "usd",
            status: "open",
          },
        },
      },
    },
  ],
  sign({ payload, secret, timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("evt");
    const signedPayload = `${ts}.${payload}`;
    const v1 = hmacHex("sha256", secret, signedPayload);
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/json",
        "Stripe-Signature": `t=${ts},v1=${v1}`,
        "User-Agent": "Stripe/1.0 (+https://stripe.com/docs/webhooks)",
      },
    };
  },
  verify({ payload, secret, headers, toleranceSeconds = 300, now }) {
    const header = getHeader(headers, "stripe-signature");
    if (!header) {
      return { valid: false, reason: "Missing Stripe-Signature header" };
    }
    const parts = header.split(",").map((p) => p.trim());
    let tsStr: string | undefined;
    const v1Sigs: string[] = [];
    for (const part of parts) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      const key = part.slice(0, idx);
      const val = part.slice(idx + 1);
      if (key === "t") tsStr = val;
      if (key === "v1") v1Sigs.push(val);
    }
    if (!tsStr || v1Sigs.length === 0) {
      return { valid: false, reason: "Malformed Stripe-Signature header (missing t or v1)" };
    }
    const ts = Number(tsStr);
    const tsErr = checkTimestampTolerance(ts, nowUnixSeconds(now), toleranceSeconds);
    if (tsErr) {
      return { valid: false, reason: tsErr, timestamp: ts, scheme: "v1" };
    }
    const expected = hmacHex("sha256", secret, `${ts}.${payload}`);
    const matched = v1Sigs.some((sig) => safeEqual(sig, expected));
    return matched
      ? { valid: true, timestamp: ts, scheme: "v1" }
      : { valid: false, reason: "HMAC-SHA256 signature mismatch", timestamp: ts, scheme: "v1" };
  },
};
