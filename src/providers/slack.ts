import {
  checkTimestampTolerance,
  getHeader,
  hmacHex,
  nowUnixSeconds,
  randomId,
  safeEqual,
} from "../crypto.js";
import type { WebhookProvider } from "../types.js";

export const slackProvider: WebhookProvider = {
  id: "slack",
  displayName: "Slack",
  docsUrl: "https://api.slack.com/authentication/verifying-requests-from-slack",
  signatureHeader: "X-Slack-Signature",
  defaultSecretHint: "slack_signing_secret",
  defaultContentType: "application/json",
  events: [
    {
      name: "app_mention",
      description: "Subscribe to only the message events that mention your app or bot.",
      payload: {
        token: "verification_token",
        team_id: "T0001HOOK",
        type: "event_callback",
        event_id: "Ev01HOOKTAPE",
        event_time: 1735689600,
        event: {
          type: "app_mention",
          user: "U01DEV",
          text: "<@U01BOT> deploy status",
          ts: "1735689600.000100",
          channel: "C01ENGINEERING",
        },
      },
    },
    {
      name: "url_verification",
      description: "Slack endpoint ownership verification challenge.",
      payload: {
        token: "verification_token",
        challenge: "3eZbrw1aBm2rZgRNFdxV2595E9CY3gmdALWMmHkvFXO7tYXAYM8P",
        type: "url_verification",
      },
    },
  ],
  sign({ payload, secret, timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("slk");
    const baseString = `v0:${ts}:${payload}`;
    const digest = hmacHex("sha256", secret, baseString);
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/json",
        "X-Slack-Request-Timestamp": String(ts),
        "X-Slack-Signature": `v0=${digest}`,
        "User-Agent": "Slackbot 1.0 (+https://api.slack.com/robots)",
      },
    };
  },
  verify({ payload, secret, headers, toleranceSeconds = 300, now }) {
    const sig = getHeader(headers, "x-slack-signature");
    const tsHeader = getHeader(headers, "x-slack-request-timestamp");
    if (!sig || !tsHeader) {
      return { valid: false, reason: "Missing X-Slack-Signature or X-Slack-Request-Timestamp header" };
    }
    const ts = Number(tsHeader);
    const tsErr = checkTimestampTolerance(ts, nowUnixSeconds(now), toleranceSeconds);
    if (tsErr) {
      return { valid: false, reason: tsErr, timestamp: ts, scheme: "v0" };
    }
    const expected = `v0=${hmacHex("sha256", secret, `v0:${ts}:${payload}`)}`;
    return safeEqual(sig, expected)
      ? { valid: true, timestamp: ts, scheme: "v0" }
      : { valid: false, reason: "Slack v0 signature mismatch", timestamp: ts, scheme: "v0" };
  },
};
