import type { WebhookProvider } from "../types.js";
import { signStandardWebhooks, verifyStandardWebhooks } from "./standard-webhooks.js";

export const clerkProvider: WebhookProvider = {
  id: "clerk",
  displayName: "Clerk (Svix)",
  docsUrl: "https://clerk.com/docs/webhooks/sync-data",
  signatureHeader: "svix-signature",
  defaultSecretHint: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
  defaultContentType: "application/json",
  events: [
    {
      name: "user.created",
      description: "Triggered when a new user signs up in Clerk.",
      payload: {
        type: "user.created",
        object: "event",
        data: {
          id: "user_2Hooktape001",
          first_name: "Ada",
          last_name: "Lovelace",
          email_addresses: [{ id: "idn_001", email_address: "ada@example.com" }],
          created_at: 1735689600000,
        },
      },
    },
    {
      name: "session.created",
      description: "Triggered when a user session starts.",
      payload: {
        type: "session.created",
        object: "event",
        data: {
          id: "sess_2Hooktape001",
          user_id: "user_2Hooktape001",
          status: "active",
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
