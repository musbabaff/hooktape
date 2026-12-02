import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { CaptureDiff, CapturedWebhook, TapeDocument } from "./types.js";

export class TapeStore {
  private readonly filePath?: string;
  private doc: TapeDocument;

  constructor(filePath?: string) {
    this.filePath = filePath;
    if (filePath && existsSync(filePath)) {
      const raw = readFileSync(filePath, "utf8");
      this.doc = JSON.parse(raw) as TapeDocument;
    } else {
      const now = new Date().toISOString();
      this.doc = {
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        captures: [],
      };
    }
  }

  public append(capture: CapturedWebhook): void {
    this.doc.captures.push(capture);
    this.doc = {
      ...this.doc,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
  }

  public list(): readonly CapturedWebhook[] {
    return this.doc.captures;
  }

  public get(idOrIndex: string | number): CapturedWebhook | undefined {
    if (typeof idOrIndex === "number") {
      return this.doc.captures[idOrIndex];
    }
    const asNumber = Number(idOrIndex);
    if (Number.isInteger(asNumber) && asNumber >= 0 && asNumber < this.doc.captures.length) {
      return this.doc.captures[asNumber];
    }
    return this.doc.captures.find((c) => c.id === idOrIndex);
  }

  public clear(): void {
    this.doc = {
      schemaVersion: 1,
      createdAt: this.doc.createdAt,
      updatedAt: new Date().toISOString(),
      captures: [],
    };
    this.persist();
  }

  public toDocument(): TapeDocument {
    return this.doc;
  }

  private persist(): void {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, `${JSON.stringify(this.doc, null, 2)}\n`, "utf8");
  }
}

export function loadTape(filePath: string): TapeDocument {
  const raw = readFileSync(filePath, "utf8");
  return JSON.parse(raw) as TapeDocument;
}

function diffJsonValues(
  a: unknown,
  b: unknown,
  prefix: string,
  out: CaptureDiff["jsonDiff"],
): void {
  if (Object.is(a, b)) return;
  if (
    typeof a === "object" &&
    a !== null &&
    typeof b === "object" &&
    b !== null &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const recA = a as Record<string, unknown>;
    const recB = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(recA), ...Object.keys(recB)]);
    for (const key of Array.from(keys).sort()) {
      const nextPath = prefix ? `${prefix}.${key}` : key;
      const inA = Object.prototype.hasOwnProperty.call(recA, key);
      const inB = Object.prototype.hasOwnProperty.call(recB, key);
      if (!inA && inB) {
        out.push({ path: nextPath, kind: "added", after: recB[key] });
      } else if (inA && !inB) {
        out.push({ path: nextPath, kind: "removed", before: recA[key] });
      } else {
        diffJsonValues(recA[key], recB[key], nextPath, out);
      }
    }
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const maxLen = Math.max(a.length, b.length);
    for (let i = 0; i < maxLen; i += 1) {
      const nextPath = `${prefix}[${i}]`;
      if (i >= a.length) {
        out.push({ path: nextPath, kind: "added", after: b[i] });
      } else if (i >= b.length) {
        out.push({ path: nextPath, kind: "removed", before: a[i] });
      } else {
        diffJsonValues(a[i], b[i], nextPath, out);
      }
    }
    return;
  }
  out.push({ path: prefix || "$", kind: "changed", before: a, after: b });
}

export function diffCaptures(before: CapturedWebhook, after: CapturedWebhook): CaptureDiff {
  const addedHeaders: Record<string, string> = {};
  const removedHeaders: Record<string, string> = {};
  const changedHeaders: Record<string, { before: string; after: string }> = {};

  const normA = Object.fromEntries(
    Object.entries(before.headers).map(([k, v]) => [k.toLowerCase(), v]),
  );
  const normB = Object.fromEntries(
    Object.entries(after.headers).map(([k, v]) => [k.toLowerCase(), v]),
  );

  const allKeys = new Set([...Object.keys(normA), ...Object.keys(normB)]);
  for (const key of Array.from(allKeys).sort()) {
    const valA = normA[key];
    const valB = normB[key];
    if (valA === undefined && valB !== undefined) {
      addedHeaders[key] = valB;
    } else if (valA !== undefined && valB === undefined) {
      removedHeaders[key] = valA;
    } else if (valA !== undefined && valB !== undefined && valA !== valB) {
      changedHeaders[key] = { before: valA, after: valB };
    }
  }

  const jsonDiff: CaptureDiff["jsonDiff"] = [];
  const bodyEqual = before.body === after.body;
  if (!bodyEqual) {
    try {
      const parsedA: unknown = JSON.parse(before.body);
      const parsedB: unknown = JSON.parse(after.body);
      diffJsonValues(parsedA, parsedB, "", jsonDiff);
    } catch {
      jsonDiff.push({ path: "$", kind: "changed", before: before.body, after: after.body });
    }
  }

  return {
    addedHeaders,
    removedHeaders,
    changedHeaders,
    bodyEqual,
    jsonDiff,
  };
}
