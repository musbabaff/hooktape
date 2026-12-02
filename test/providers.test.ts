import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSignedWebhook,
  detectProviderFromHeaders,
  getProvider,
  listProviders,
  registerProvider,
  verifyWebhook,
} from "../src/index.js";

describe("hooktape providers", () => {
  const providers = listProviders();

  it("ships with 12 built-in providers", () => {
    assert.equal(providers.length, 12);
  });

  for (const provider of providers) {
    it(`${provider.id}: signs, verifies, detects headers, and rejects tampering`, () => {
      const secret =
        provider.id === "standard-webhooks" || provider.id === "clerk" || provider.id === "resend"
          ? "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"
          : "super_secret_test_key_12345";
      const targetUrl = `http://localhost:3000/webhooks/${provider.id}`;
      const fixedTs = 1_735_689_600;

      const built = buildSignedWebhook({
        providerId: provider.id,
        url: targetUrl,
        secret,
        timestamp: fixedTs,
      });

      const ok = verifyWebhook({
        providerId: provider.id,
        payload: built.payload,
        secret,
        headers: built.headers,
        now: fixedTs + 10,
        toleranceSeconds: 300,
        url: targetUrl,
      });
      assert.equal(ok.valid, true, `${provider.id} failed valid verification: ${ok.reason}`);

      const tamperedPayload =
        provider.id === "iyzico"
          ? built.payload.replace("SUCCESS", "FAILED")
          : `${built.payload} `;
      const tampered = verifyWebhook({
        providerId: provider.id,
        payload: tamperedPayload,
        secret,
        headers: built.headers,
        now: fixedTs + 10,
        toleranceSeconds: 300,
        url: targetUrl,
      });
      assert.equal(tampered.valid, false, `${provider.id} accepted tampered payload`);

      const wrongSecret = verifyWebhook({
        providerId: provider.id,
        payload: built.payload,
        secret: "whsec_wrong_secret_value_0000000000000000",
        headers: built.headers,
        now: fixedTs + 10,
        toleranceSeconds: 300,
        url: targetUrl,
      });
      assert.equal(wrongSecret.valid, false, `${provider.id} accepted wrong secret`);

      const detected = detectProviderFromHeaders(built.headers);
      assert.ok(detected, `${provider.id} headers should be auto-detected`);
    });
  }

  it("enforces timestamp replay tolerance on timestamped providers", () => {
    const fixedTs = 1_735_689_600;
    for (const id of ["stripe", "slack", "paddle", "standard-webhooks", "clerk"]) {
      const secret = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
      const built = buildSignedWebhook({
        providerId: id,
        url: "http://localhost:3000/hook",
        secret,
        timestamp: fixedTs,
      });
      const expired = verifyWebhook({
        providerId: id,
        payload: built.payload,
        secret,
        headers: built.headers,
        now: fixedTs + 900,
        toleranceSeconds: 300,
      });
      assert.equal(expired.valid, false, `${id} should reject expired timestamp`);
      assert.match(expired.reason ?? "", /tolerance/i);
    }
  });

  it("supports registering custom third-party providers at runtime", () => {
    registerProvider({
      id: "acme-custom",
      displayName: "Acme Custom",
      docsUrl: "https://example.com/webhooks",
      signatureHeader: "X-Acme-Sig",
      defaultSecretHint: "acme_secret",
      defaultContentType: "application/json",
      events: [{ name: "ping", description: "Ping event", payload: { ok: true } }],
      sign: ({ secret }) => ({
        timestamp: 1,
        deliveryId: "acme_1",
        headers: { "Content-Type": "application/json", "X-Acme-Sig": `plain:${secret}` },
      }),
      verify: ({ secret, headers }) => ({
        valid: headers["X-Acme-Sig"] === `plain:${secret}`,
      }),
    });

    assert.equal(getProvider("acme-custom")?.displayName, "Acme Custom");
    const built = buildSignedWebhook({
      providerId: "acme-custom",
      url: "http://localhost/hook",
      secret: "abc",
    });
    assert.equal(
      verifyWebhook({
        providerId: "acme-custom",
        payload: built.payload,
        secret: "abc",
        headers: built.headers,
      }).valid,
      true,
    );
  });
});
