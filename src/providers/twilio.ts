import { getHeader, hmacBase64, nowUnixSeconds, randomId, safeEqual } from "../crypto.js";
import type { WebhookProvider } from "../types.js";

function buildTwilioSignatureBase(url: string, payload: string): string {
  const params = new URLSearchParams(payload);
  const keys = Array.from(new Set(params.keys())).sort();
  let base = url;
  for (const key of keys) {
    for (const value of params.getAll(key)) {
      base += key + value;
    }
  }
  return base;
}

export const twilioProvider: WebhookProvider = {
  id: "twilio",
  displayName: "Twilio",
  docsUrl: "https://www.twilio.com/docs/usage/webhooks/webhooks-security",
  signatureHeader: "X-Twilio-Signature",
  defaultSecretHint: "twilio_auth_token",
  defaultContentType: "application/x-www-form-urlencoded",
  events: [
    {
      name: "sms.received",
      description: "Incoming SMS webhook delivered as form-urlencoded fields.",
      contentType: "application/x-www-form-urlencoded",
      payload:
        "MessageSid=SM00000000000000000000000000000001&AccountSid=AC00000000000000000000000000000001&From=%2B15550100&To=%2B15550199&Body=Hello+from+hooktape",
    },
  ],
  sign({ payload, secret, url = "http://localhost:3000/webhooks/twilio", timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("twl");
    const base = buildTwilioSignatureBase(url, payload);
    const sig = hmacBase64("sha1", secret, base);
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Twilio-Signature": sig,
      },
    };
  },
  verify({ payload, secret, headers, url = "http://localhost:3000/webhooks/twilio" }) {
    const sig = getHeader(headers, "x-twilio-signature");
    if (!sig) {
      return { valid: false, reason: "Missing X-Twilio-Signature header" };
    }
    const expected = hmacBase64("sha1", secret, buildTwilioSignatureBase(url, payload));
    return safeEqual(sig, expected)
      ? { valid: true, scheme: "hmac-sha1-url-params" }
      : { valid: false, reason: "Twilio X-Twilio-Signature mismatch", scheme: "hmac-sha1-url-params" };
  },
};
