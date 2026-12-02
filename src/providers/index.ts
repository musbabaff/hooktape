import type { WebhookProvider } from "../types.js";
import { clerkProvider } from "./clerk.js";
import { githubProvider } from "./github.js";
import { iyzicoProvider } from "./iyzico.js";
import { lemonSqueezyProvider } from "./lemonsqueezy.js";
import { linearProvider } from "./linear.js";
import { paddleProvider } from "./paddle.js";
import { resendProvider } from "./resend.js";
import { shopifyProvider } from "./shopify.js";
import { slackProvider } from "./slack.js";
import { standardWebhooksProvider } from "./standard-webhooks.js";
import { stripeProvider } from "./stripe.js";
import { twilioProvider } from "./twilio.js";

const registry = new Map<string, WebhookProvider>();

const builtInProviders: readonly WebhookProvider[] = [
  stripeProvider,
  githubProvider,
  shopifyProvider,
  slackProvider,
  linearProvider,
  standardWebhooksProvider,
  clerkProvider,
  resendProvider,
  lemonSqueezyProvider,
  paddleProvider,
  twilioProvider,
  iyzicoProvider,
];

for (const provider of builtInProviders) {
  registry.set(provider.id, provider);
}

export function registerProvider(provider: WebhookProvider): void {
  registry.set(provider.id.toLowerCase(), provider);
}

export function getProvider(id: string): WebhookProvider | undefined {
  return registry.get(id.toLowerCase());
}

export function listProviders(): WebhookProvider[] {
  return Array.from(registry.values());
}

export function detectProviderFromHeaders(
  headers: Record<string, string | string[] | undefined>,
): string | undefined {
  const lower = new Set(Object.keys(headers).map((k) => k.toLowerCase()));
  if (lower.has("stripe-signature")) return "stripe";
  if (lower.has("x-hub-signature-256") || lower.has("x-github-event")) return "github";
  if (lower.has("x-shopify-hmac-sha256")) return "shopify";
  if (lower.has("x-slack-signature")) return "slack";
  if (lower.has("linear-signature")) return "linear";
  if (lower.has("paddle-signature")) return "paddle";
  if (lower.has("x-twilio-signature")) return "twilio";
  if (lower.has("x-iyz-signature-v3")) return "iyzico";
  if (lower.has("webhook-signature")) return "standard-webhooks";
  if (lower.has("svix-signature")) return "clerk";
  if (lower.has("x-signature") && lower.has("x-event-name")) return "lemonsqueezy";
  return undefined;
}

export {
  clerkProvider,
  githubProvider,
  iyzicoProvider,
  lemonSqueezyProvider,
  linearProvider,
  paddleProvider,
  resendProvider,
  shopifyProvider,
  slackProvider,
  standardWebhooksProvider,
  stripeProvider,
  twilioProvider,
};
