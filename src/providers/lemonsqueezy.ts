import { getHeader, hmacHex, nowUnixSeconds, randomId, safeEqual } from "../crypto.js";
import type { WebhookProvider } from "../types.js";

export const lemonSqueezyProvider: WebhookProvider = {
  id: "lemonsqueezy",
  displayName: "Lemon Squeezy",
  docsUrl: "https://docs.lemonsqueezy.com/help/webhooks#signing-requests",
  signatureHeader: "X-Signature",
  defaultSecretHint: "ls_signing_secret",
  defaultContentType: "application/json",
  events: [
    {
      name: "order_created",
      description: "Fired when an order is successfully placed.",
      payload: {
        meta: { event_name: "order_created", custom_data: { user_id: "usr_42" } },
        data: {
          id: "1001",
          type: "orders",
          attributes: {
            status: "paid",
            currency: "USD",
            total: 2900,
            user_email: "buyer@example.com",
          },
        },
      },
    },
    {
      name: "subscription_created",
      description: "Fired when a new subscription starts.",
      payload: {
        meta: { event_name: "subscription_created" },
        data: {
          id: "2001",
          type: "subscriptions",
          attributes: { status: "active", product_name: "Pro Plan", user_email: "buyer@example.com" },
        },
      },
    },
  ],
  sign({ payload, secret, event = "order_created", timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("ls");
    const sig = hmacHex("sha256", secret, payload);
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/json",
        "X-Event-Name": event,
        "X-Signature": sig,
      },
    };
  },
  verify({ payload, secret, headers }) {
    const sig = getHeader(headers, "x-signature");
    if (!sig) {
      return { valid: false, reason: "Missing X-Signature header" };
    }
    const expected = hmacHex("sha256", secret, payload);
    return safeEqual(sig, expected)
      ? { valid: true, scheme: "hmac-sha256" }
      : { valid: false, reason: "Lemon Squeezy HMAC-SHA256 mismatch", scheme: "hmac-sha256" };
  },
};
