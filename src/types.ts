export interface SampleEvent {
  readonly name: string;
  readonly description: string;
  readonly payload: Record<string, unknown> | string;
  readonly contentType?: string;
  readonly extraHeaders?: Record<string, string>;
}

export interface SignInput {
  readonly payload: string;
  readonly secret: string;
  readonly event?: string;
  readonly timestamp?: number;
  readonly deliveryId?: string;
  readonly url?: string;
}

export interface SignatureResult {
  readonly headers: Record<string, string>;
  readonly timestamp: number;
  readonly deliveryId: string;
}

export interface VerifyInput {
  readonly payload: string;
  readonly secret: string;
  readonly headers: Record<string, string | string[] | undefined>;
  readonly toleranceSeconds?: number;
  readonly now?: number;
  readonly url?: string;
}

export interface VerifyResult {
  readonly valid: boolean;
  readonly reason?: string;
  readonly timestamp?: number;
  readonly scheme?: string;
}

export interface WebhookProvider {
  readonly id: string;
  readonly displayName: string;
  readonly docsUrl: string;
  readonly signatureHeader: string;
  readonly defaultSecretHint: string;
  readonly defaultContentType: string;
  readonly events: readonly SampleEvent[];
  sign(input: SignInput): SignatureResult;
  verify(input: VerifyInput): VerifyResult;
}

export interface CapturedWebhook {
  readonly id: string;
  readonly receivedAt: string;
  readonly method: string;
  readonly path: string;
  readonly query: Record<string, string>;
  readonly headers: Record<string, string>;
  readonly body: string;
  readonly contentType: string;
  readonly detectedProvider?: string;
  readonly verification?: VerifyResult;
  readonly forwarded?: {
    readonly targetUrl: string;
    readonly status: number;
    readonly durationMs: number;
    readonly responseBody: string;
    readonly error?: string;
  };
}

export interface TapeDocument {
  readonly schemaVersion: 1;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly captures: CapturedWebhook[];
}

export interface CaptureDiff {
  readonly addedHeaders: Record<string, string>;
  readonly removedHeaders: Record<string, string>;
  readonly changedHeaders: Record<string, { before: string; after: string }>;
  readonly bodyEqual: boolean;
  readonly jsonDiff: Array<{
    path: string;
    kind: "added" | "removed" | "changed";
    before?: unknown;
    after?: unknown;
  }>;
}
