import { getHeader, hmacHex, nowUnixSeconds, randomId, safeEqual } from "../crypto.js";
import type { WebhookProvider } from "../types.js";

interface IyzicoWebhookPayload {
  iyziEventType?: string;
  paymentConversationId?: string;
  paymentId?: string | number;
  status?: string;
  token?: string;
}

function buildIyzicoV3Key(secret: string, payload: string): string {
  const parsed = JSON.parse(payload) as IyzicoWebhookPayload;
  const eventType = String(parsed.iyziEventType ?? "");
  const conversationId = String(parsed.paymentConversationId ?? "");
  const paymentId = String(parsed.paymentId ?? "");
  const status = String(parsed.status ?? "");
  if (parsed.token) {
    return `${secret}${eventType}${parsed.token}${conversationId}${paymentId}${status}`;
  }
  return `${secret}${eventType}${conversationId}${paymentId}${status}`;
}

export const iyzicoProvider: WebhookProvider = {
  id: "iyzico",
  displayName: "iyzico (v3)",
  docsUrl: "https://docs.iyzico.com/ek-servisler/webhook",
  signatureHeader: "X-IYZ-SIGNATURE-V3",
  defaultSecretHint: "sandbox-secret-key",
  defaultContentType: "application/json",
  events: [
    {
      name: "API_AUTH",
      description: "Direct API payment authorization webhook.",
      payload: {
        iyziEventTime: 1735689600000,
        iyziEventType: "API_AUTH",
        iyziReferenceCode: "ref_hooktape_001",
        paymentId: "12345678",
        paymentConversationId: "conv_hooktape_001",
        status: "SUCCESS",
      },
    },
    {
      name: "CHECKOUT_FORM_AUTH",
      description: "Checkout form payment completion webhook.",
      payload: {
        iyziEventTime: 1735689600000,
        iyziEventType: "CHECKOUT_FORM_AUTH",
        iyziReferenceCode: "ref_hooktape_002",
        token: "tok_hooktape_002",
        paymentId: "12345679",
        paymentConversationId: "conv_hooktape_002",
        status: "SUCCESS",
      },
    },
  ],
  sign({ payload, secret, timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("iyz");
    const sig = hmacHex("sha256", secret, buildIyzicoV3Key(secret, payload));
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/json",
        "X-IYZ-SIGNATURE-V3": sig,
      },
    };
  },
  verify({ payload, secret, headers }) {
    const sig = getHeader(headers, "x-iyz-signature-v3");
    if (!sig) {
      return { valid: false, reason: "Missing X-IYZ-SIGNATURE-V3 header" };
    }
    try {
      const expected = hmacHex("sha256", secret, buildIyzicoV3Key(secret, payload));
      return safeEqual(sig, expected)
        ? { valid: true, scheme: "iyz-v3-hmac-sha256" }
        : { valid: false, reason: "iyzico X-IYZ-SIGNATURE-V3 mismatch", scheme: "iyz-v3-hmac-sha256" };
    } catch {
      return { valid: false, reason: "iyzico payload must be valid JSON" };
    }
  },
};
