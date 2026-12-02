import { getHeader, hmacHex, nowUnixSeconds, randomId, safeEqual } from "../crypto.js";
import type { WebhookProvider } from "../types.js";

export const githubProvider: WebhookProvider = {
  id: "github",
  displayName: "GitHub",
  docsUrl: "https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries",
  signatureHeader: "X-Hub-Signature-256",
  defaultSecretHint: "gh_webhook_secret",
  defaultContentType: "application/json",
  events: [
    {
      name: "push",
      description: "One or more commits pushed to a repository branch.",
      payload: {
        ref: "refs/heads/main",
        before: "0000000000000000000000000000000000000000",
        after: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
        repository: {
          id: 987654321,
          name: "hooktape",
          full_name: "musbabaff/hooktape",
          private: false,
        },
        pusher: { name: "octocat", email: "octocat@github.com" },
        commits: [
          {
            id: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
            message: "feat: add webhook replay support",
            added: ["src/replay.ts"],
            modified: [],
            removed: [],
          },
        ],
      },
    },
    {
      name: "pull_request",
      description: "Activity related to a pull request.",
      payload: {
        action: "opened",
        number: 42,
        pull_request: {
          id: 42001,
          number: 42,
          state: "open",
          title: "feat: add new webhook provider",
          user: { login: "contributor" },
          base: { ref: "main" },
          head: { ref: "feat/provider" },
        },
        repository: { full_name: "musbabaff/hooktape" },
      },
    },
    {
      name: "issues",
      description: "Activity related to an issue.",
      payload: {
        action: "opened",
        issue: {
          number: 17,
          title: "Add support for custom signing headers",
          state: "open",
          labels: [{ name: "enhancement" }],
        },
        repository: { full_name: "musbabaff/hooktape" },
      },
    },
    {
      name: "release",
      description: "Activity related to a release.",
      payload: {
        action: "published",
        release: {
          tag_name: "v1.0.0",
          name: "v1.0.0",
          draft: false,
          prerelease: false,
        },
        repository: { full_name: "musbabaff/hooktape" },
      },
    },
  ],
  sign({ payload, secret, event = "push", timestamp, deliveryId }) {
    const ts = nowUnixSeconds(timestamp);
    const id = deliveryId ?? randomId("gh");
    const sig256 = hmacHex("sha256", secret, payload);
    const sig1 = hmacHex("sha1", secret, payload);
    return {
      timestamp: ts,
      deliveryId: id,
      headers: {
        "Content-Type": "application/json",
        "X-GitHub-Event": event,
        "X-GitHub-Delivery": id,
        "X-Hub-Signature": `sha1=${sig1}`,
        "X-Hub-Signature-256": `sha256=${sig256}`,
        "User-Agent": "GitHub-Hookshot/hooktape",
      },
    };
  },
  verify({ payload, secret, headers }) {
    const header256 = getHeader(headers, "x-hub-signature-256");
    if (!header256) {
      return { valid: false, reason: "Missing X-Hub-Signature-256 header" };
    }
    if (!header256.startsWith("sha256=")) {
      return { valid: false, reason: "X-Hub-Signature-256 must begin with 'sha256='" };
    }
    const expected = `sha256=${hmacHex("sha256", secret, payload)}`;
    return safeEqual(header256, expected)
      ? { valid: true, scheme: "sha256" }
      : { valid: false, reason: "HMAC-SHA256 signature mismatch", scheme: "sha256" };
  },
};
