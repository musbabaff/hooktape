import { getHeader, hmacHex, nowUnixSeconds, randomId, safeEqual } from "../crypto.js";
import type { WebhookProvider } from "../types.js";

export const linearProvider: WebhookProvider = {
  id: "linear",
  displayName: "Linear",
  docsUrl: "https://developers.linear.app/docs/graphql/webhooks#signature-verification",
  signatureHeader: "Linear-Signature",
  defaultSecretHint: "lin_wh_secret",
  defaultContentType: "application/json",
  events: [
    {
      name: "Issue.create",
      description: "Fired when a new Linear issue is created.",
      payload: {
        action: "create",
        type: "Issue",
        createdAt: "2026-01-01T12:00:00.000Z",
        webhookTimestamp: 1735732800000,
        data: {
          id: "iss_01hooktape",
          identifier: "ENG-104",
          title: "Verify webhook signature middleware",
          priority: 2,
          state: { name: "In Progress", type: "started" },
        },
      },
    },
    {
      name: "Comment.create",
      description: "Fired when a new comment is added to an issue.",
      payload: {
        action: "create",
        type: "Comment",
        createdAt: "2026-01-01T12:05:00.000Z",
        data: {
          id: "cmt_01hooktape",
          body: "Reproduced locally using hooktape.",
          issueId: "iss_01hooktape",
        },
      },
    },
  ],
  sign({ payload, secret, event = "Issue", timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("lin");
    const sig = hmacHex("sha256", secret, payload);
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/json",
        "Linear-Signature": sig,
        "Linear-Delivery": id,
        "Linear-Event": event.split(".")[0] ?? "Issue",
      },
    };
  },
  verify({ payload, secret, headers }) {
    const sig = getHeader(headers, "linear-signature");
    if (!sig) {
      return { valid: false, reason: "Missing Linear-Signature header" };
    }
    const expected = hmacHex("sha256", secret, payload);
    return safeEqual(sig, expected)
      ? { valid: true, scheme: "hmac-sha256" }
      : { valid: false, reason: "Linear HMAC-SHA256 mismatch", scheme: "hmac-sha256" };
  },
};
