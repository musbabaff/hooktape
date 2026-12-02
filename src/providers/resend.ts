import type { WebhookProvider } from "../types.js";
import { signStandardWebhooks, verifyStandardWebhooks } from "./standard-webhooks.js";

export const resendProvider: WebhookProvider = {
  id: "resend",
  displayName: "Resend",
  docsUrl: "https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests",
  signatureHeader: "svix-signature",
  defaultSecretHint: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
  defaultContentType: "application/json",
  events: [
    {
      name: "email.delivered",
      description: "Resend successfully delivered the email to the recipient mail server.",
      payload: {
        type: "email.delivered",
        created_at: "2026-01-01T12:00:00.000Z",
        data: {
          email_id: "56761188-7520-42d8-8898-ff6fc54ce618",
          from: "Acme <onboarding@acme.dev>",
          to: ["dev@example.com"],
          subject: "Welcome to Acme",
        },
      },
    },
    {
      name: "email.bounced",
      description: "The recipient mail server permanently rejected the email.",
      payload: {
        type: "email.bounced",
        created_at: "2026-01-01T12:01:00.000Z",
        data: {
          email_id: "56761188-7520-42d8-8898-ff6fc54ce619",
          from: "Acme <onboarding@acme.dev>",
          to: ["invalid@example.com"],
          bounce: { message: "550 5.1.1 User unknown" },
        },
      },
    },
  ],
  sign({ payload, secret, timestamp, deliveryId }) {
    return signStandardWebhooks("svix", payload, secret, timestamp, deliveryId);
  },
  verify(input) {
    return verifyStandardWebhooks("svix", input);
  },
};
