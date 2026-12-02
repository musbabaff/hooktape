import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { diffCaptures, loadTape, replayCapture, sendWebhook, startStudio } from "../src/index.js";

describe("hooktape studio, store, replay & diff", () => {
  it("captures, verifies, persists to tape, serves studio UI, and replays to downstream server", async () => {
    const workdir = mkdtempSync(join(tmpdir(), "hooktape-test-"));
    const tapeFile = join(workdir, "session.tape.json");

    const receivedAtTarget: Array<{ body: string; sig?: string }> = [];
    const targetServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        receivedAtTarget.push({
          body: Buffer.concat(chunks).toString("utf8"),
          sig: String(req.headers["stripe-signature"] ?? ""),
        });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ handled: true }));
      });
    });

    await new Promise<void>((resolve) => targetServer.listen(0, "127.0.0.1", () => resolve()));
    const targetAddr = targetServer.address();
    const targetPort = typeof targetAddr === "object" && targetAddr ? targetAddr.port : 0;
    const targetUrl = `http://127.0.0.1:${targetPort}/api/webhooks/stripe`;

    const studio = await startStudio({
      port: 0,
      tapeFile,
      verifyProvider: "stripe",
      verifySecret: "whsec_studio_secret",
      forwardUrl: targetUrl,
    });

    try {
      const uiRes = await fetch(studio.studioUrl);
      assert.equal(uiRes.status, 200);
      const html = await uiRes.text();
      assert.match(html, /hooktape studio/);

      const sent1 = await sendWebhook({
        providerId: "stripe",
        url: `${studio.url}/webhooks/stripe`,
        secret: "whsec_studio_secret",
        event: "payment_intent.succeeded",
      });
      assert.equal(sent1.status, 200);
      assert.equal(receivedAtTarget.length, 1);

      const sent2 = await sendWebhook({
        providerId: "stripe",
        url: `${studio.url}/webhooks/stripe`,
        secret: "whsec_studio_secret",
        event: "checkout.session.completed",
      });
      assert.equal(sent2.status, 200);
      assert.equal(receivedAtTarget.length, 2);

      const tape = loadTape(tapeFile);
      assert.equal(tape.captures.length, 2);
      assert.equal(tape.captures[0]?.detectedProvider, "stripe");
      assert.equal(tape.captures[0]?.verification?.valid, true);
      assert.equal(tape.captures[0]?.forwarded?.status, 200);

      const replay = await replayCapture(tape.captures[0]!, {
        targetUrl,
        resignProvider: "stripe",
        resignSecret: "whsec_new_secret",
      });
      assert.equal(replay.ok, true);
      assert.equal(receivedAtTarget.length, 3);

      const diff = diffCaptures(tape.captures[0]!, tape.captures[1]!);
      assert.equal(diff.bodyEqual, false);
      assert.ok(diff.jsonDiff.some((entry) => entry.path === "type" && entry.kind === "changed"));
    } finally {
      await studio.close();
      await new Promise<void>((resolve) => targetServer.close(() => resolve()));
      rmSync(workdir, { recursive: true, force: true });
    }
  });
});
