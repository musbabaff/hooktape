import {
  checkTimestampTolerance,
  decodeWhsecSecret,
  getHeader,
  hmacBase64,
  nowUnixSeconds,
  randomId,
  safeEqual,
} from "../crypto.js";
import type { SignatureResult, VerifyInput, VerifyResult, WebhookProvider } from "../types.js";

export function signStandardWebhooks(
  headerPrefix: "webhook" | "svix",
  payload: string,
  secret: string,
  timestamp?: number,
  deliveryId?: string,
): SignatureResult {
  const ts = nowUnixSeconds(timestamp);
  const id = deliveryId ?? randomId("msg");
  const key = decodeWhsecSecret(secret);
  const sig = hmacBase64("sha256", key, `${id}.${ts}.${payload}`);
  return {
    timestamp: ts,
    deliveryId: id,
    headers: {
      "Content-Type": "application/json",
      [`${headerPrefix}-id`]: id,
      [`${headerPrefix}-timestamp`]: String(ts),
      [`${headerPrefix}-signature`]: `v1,${sig}`,
    },
  };
}

export function verifyStandardWebhooks(
  headerPrefix: "webhook" | "svix",
  { payload, secret, headers, toleranceSeconds = 300, now }: VerifyInput,
): VerifyResult {
  const id = getHeader(headers, `${headerPrefix}-id`);
  const tsHeader = getHeader(headers, `${headerPrefix}-timestamp`);
  const sigHeader = getHeader(headers, `${headerPrefix}-signature`);
  if (!id || !tsHeader || !sigHeader) {
    return {
      valid: false,
      reason: `Missing ${headerPrefix}-id, ${headerPrefix}-timestamp, or ${headerPrefix}-signature header`,
    };
  }
  const ts = Number(tsHeader);
  const tsErr = checkTimestampTolerance(ts, nowUnixSeconds(now), toleranceSeconds);
  if (tsErr) {
    return { valid: false, reason: tsErr, timestamp: ts, scheme: "v1" };
  }
  const key = decodeWhsecSecret(secret);
  const expected = hmacBase64("sha256", key, `${id}.${ts}.${payload}`);
  const signatures = sigHeader
    .split(" ")
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of signatures) {
    const [version, value] = entry.split(",");
    if (version === "v1" && value && safeEqual(value, expected)) {
      return { valid: true, timestamp: ts, scheme: "v1" };
    }
  }
  return { valid: false, reason: "Standard Webhooks v1 signature mismatch", timestamp: ts, scheme: "v1" };
}

export const standardWebhooksProvider: WebhookProvider = {
  id: "standard-webhooks",
  displayName: "Standard Webhooks",
  docsUrl: "https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md",
  signatureHeader: "webhook-signature",
  defaultSecretHint: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
  defaultContentType: "application/json",
  events: [
    {
      name: "event.created",
      description: "Generic Standard Webhooks compliant event envelope.",
      payload: {
        type: "event.created",
        timestamp: "2026-01-01T12:00:00.000Z",
        data: { id: "obj_01hooktape", status: "active" },
      },
    },
  ],
  sign({ payload, secret, timestamp, deliveryId }) {
    return signStandardWebhooks("webhook", payload, secret, timestamp, deliveryId);
  },
  verify(input) {
    return verifyStandardWebhooks("webhook", input);
  },
};
