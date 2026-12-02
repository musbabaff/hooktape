import { getProvider } from "./providers/index.js";
import type { CapturedWebhook, SignatureResult, VerifyResult } from "./types.js";

export interface SendWebhookOptions {
  readonly providerId: string;
  readonly url: string;
  readonly secret: string;
  readonly event?: string;
  readonly payload?: string | Record<string, unknown>;
  readonly extraHeaders?: Record<string, string>;
  readonly timestamp?: number;
  readonly deliveryId?: string;
  readonly timeoutMs?: number;
  readonly dryRun?: boolean;
}

export interface SendWebhookResult {
  readonly provider: string;
  readonly event: string;
  readonly url: string;
  readonly payload: string;
  readonly headers: Record<string, string>;
  readonly deliveryId: string;
  readonly timestamp: number;
  readonly dryRun: boolean;
  readonly status?: number;
  readonly ok?: boolean;
  readonly durationMs?: number;
  readonly responseBody?: string;
  readonly responseHeaders?: Record<string, string>;
}

export function buildSignedWebhook(
  options: Omit<SendWebhookOptions, "timeoutMs" | "dryRun">,
): {
  event: string;
  payload: string;
  signature: SignatureResult;
  headers: Record<string, string>;
} {
  const provider = getProvider(options.providerId);
  if (!provider) {
    throw new Error(`Unknown webhook provider: "${options.providerId}"`);
  }

  const chosenSample =
    (options.event
      ? provider.events.find((e) => e.name === options.event)
      : provider.events[0]) ?? provider.events[0];

  const eventName = options.event ?? chosenSample?.name ?? "event";
  let rawPayload: string;
  if (typeof options.payload === "string") {
    rawPayload = options.payload;
  } else if (options.payload !== undefined) {
    rawPayload = JSON.stringify(options.payload);
  } else if (chosenSample) {
    rawPayload =
      typeof chosenSample.payload === "string"
        ? chosenSample.payload
        : JSON.stringify(chosenSample.payload);
  } else {
    rawPayload = "{}";
  }

  const signature = provider.sign({
    payload: rawPayload,
    secret: options.secret,
    event: eventName,
    timestamp: options.timestamp,
    deliveryId: options.deliveryId,
    url: options.url,
  });

  const headers: Record<string, string> = {
    ...signature.headers,
    ...(chosenSample?.extraHeaders ?? {}),
    ...(options.extraHeaders ?? {}),
  };

  return {
    event: eventName,
    payload: rawPayload,
    signature,
    headers,
  };
}

export function verifyWebhook(options: {
  providerId: string;
  payload: string;
  secret: string;
  headers: Record<string, string | string[] | undefined>;
  toleranceSeconds?: number;
  now?: number;
  url?: string;
}): VerifyResult {
  const provider = getProvider(options.providerId);
  if (!provider) {
    return { valid: false, reason: `Unknown webhook provider: "${options.providerId}"` };
  }
  return provider.verify({
    payload: options.payload,
    secret: options.secret,
    headers: options.headers,
    toleranceSeconds: options.toleranceSeconds,
    now: options.now,
    url: options.url,
  });
}

export async function sendWebhook(options: SendWebhookOptions): Promise<SendWebhookResult> {
  const built = buildSignedWebhook(options);
  if (options.dryRun) {
    return {
      provider: options.providerId,
      event: built.event,
      url: options.url,
      payload: built.payload,
      headers: built.headers,
      deliveryId: built.signature.deliveryId,
      timestamp: built.signature.timestamp,
      dryRun: true,
    };
  }

  const startedAt = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  try {
    const res = await fetch(options.url, {
      method: "POST",
      headers: built.headers,
      body: built.payload,
      signal: controller.signal,
    });
    const responseBody = await res.text();
    const durationMs = Math.round(performance.now() - startedAt);
    const responseHeaders: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });
    return {
      provider: options.providerId,
      event: built.event,
      url: options.url,
      payload: built.payload,
      headers: built.headers,
      deliveryId: built.signature.deliveryId,
      timestamp: built.signature.timestamp,
      dryRun: false,
      status: res.status,
      ok: res.ok,
      durationMs,
      responseBody,
      responseHeaders,
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ReplayOptions {
  readonly targetUrl: string;
  readonly resignProvider?: string;
  readonly resignSecret?: string;
  readonly timeoutMs?: number;
}

export interface ReplayResult {
  readonly captureId: string;
  readonly targetUrl: string;
  readonly status: number;
  readonly ok: boolean;
  readonly durationMs: number;
  readonly responseBody: string;
}

const HOP_BY_HOP_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "keep-alive",
  "accept-encoding",
]);

export async function replayCapture(
  capture: CapturedWebhook,
  options: ReplayOptions,
): Promise<ReplayResult> {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(capture.headers)) {
    if (!HOP_BY_HOP_HEADERS.has(k.toLowerCase())) {
      headers[k] = v;
    }
  }

  if (options.resignProvider && options.resignSecret) {
    const provider = getProvider(options.resignProvider);
    if (!provider) {
      throw new Error(`Unknown provider for re-signing: "${options.resignProvider}"`);
    }
    const signed = provider.sign({
      payload: capture.body,
      secret: options.resignSecret,
      url: options.targetUrl,
    });
    Object.assign(headers, signed.headers);
  }

  const startedAt = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  try {
    const res = await fetch(options.targetUrl, {
      method: capture.method === "GET" ? "GET" : capture.method,
      headers,
      body: capture.method === "GET" || capture.method === "HEAD" ? undefined : capture.body,
      signal: controller.signal,
    });
    const responseBody = await res.text();
    return {
      captureId: capture.id,
      targetUrl: options.targetUrl,
      status: res.status,
      ok: res.ok,
      durationMs: Math.round(performance.now() - startedAt),
      responseBody,
    };
  } finally {
    clearTimeout(timer);
  }
}
