import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function hmacHex(
  algorithm: "sha256" | "sha1",
  secret: string | Buffer,
  data: string | Buffer,
): string {
  return createHmac(algorithm, secret).update(data).digest("hex");
}

export function hmacBase64(
  algorithm: "sha256" | "sha1",
  secret: string | Buffer,
  data: string | Buffer,
): string {
  return createHmac(algorithm, secret).update(data).digest("base64");
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export function randomHex(bytes = 16): string {
  return randomBytes(bytes).toString("hex");
}

export function randomId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString("hex")}`;
}

export function getHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      if (Array.isArray(value)) {
        return value[0];
      }
      return value;
    }
  }
  return undefined;
}

export function nowUnixSeconds(override?: number): number {
  return override ?? Math.floor(Date.now() / 1000);
}

export function checkTimestampTolerance(
  timestamp: number,
  now: number,
  toleranceSeconds: number,
): string | undefined {
  if (!Number.isFinite(timestamp)) {
    return "Signature timestamp is not a valid number";
  }
  if (toleranceSeconds > 0 && Math.abs(now - timestamp) > toleranceSeconds) {
    return `Timestamp ${timestamp} outside tolerance window (${toleranceSeconds}s, now=${now})`;
  }
  return undefined;
}

export function decodeWhsecSecret(secret: string): Buffer {
  const stripped = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  return Buffer.from(stripped, "base64");
}
