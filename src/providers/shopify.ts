import { getHeader, hmacBase64, nowUnixSeconds, randomId, safeEqual } from "../crypto.js";
import type { WebhookProvider } from "../types.js";

export const shopifyProvider: WebhookProvider = {
  id: "shopify",
  displayName: "Shopify",
  docsUrl: "https://shopify.dev/docs/apps/build/webhooks/subscribe/https#step-5-verify-the-webhook",
  signatureHeader: "X-Shopify-Hmac-Sha256",
  defaultSecretHint: "shpss_test_secret",
  defaultContentType: "application/json",
  events: [
    {
      name: "orders/create",
      description: "Occurs whenever an order is created.",
      payload: {
        id: 820982911946154500,
        email: "customer@example.com",
        total_price: "129.00",
        currency: "USD",
        financial_status: "paid",
        order_number: 1042,
        line_items: [{ id: 1, title: "Mechanical Keyboard", quantity: 1, price: "129.00" }],
      },
    },
    {
      name: "orders/paid",
      description: "Occurs whenever an order is paid.",
      payload: {
        id: 820982911946154501,
        email: "customer@example.com",
        total_price: "59.00",
        currency: "USD",
        financial_status: "paid",
      },
    },
    {
      name: "app/uninstalled",
      description: "Occurs whenever a shop uninstalls the app.",
      payload: {
        id: 548380009,
        name: "Demo Store",
        myshopify_domain: "demo-store.myshopify.com",
      },
    },
  ],
  sign({ payload, secret, event = "orders/create", timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("shpfy");
    const sig = hmacBase64("sha256", secret, payload);
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Topic": event,
        "X-Shopify-Hmac-Sha256": sig,
        "X-Shopify-Shop-Domain": "demo-store.myshopify.com",
        "X-Shopify-Webhook-Id": id,
        "X-Shopify-API-Version": "2025-01",
      },
    };
  },
  verify({ payload, secret, headers }) {
    const sig = getHeader(headers, "x-shopify-hmac-sha256");
    if (!sig) {
      return { valid: false, reason: "Missing X-Shopify-Hmac-Sha256 header" };
    }
    const expected = hmacBase64("sha256", secret, payload);
    return safeEqual(sig, expected)
      ? { valid: true, scheme: "base64-hmac-sha256" }
      : { valid: false, reason: "Shopify HMAC-SHA256 mismatch", scheme: "base64-hmac-sha256" };
  },
};
