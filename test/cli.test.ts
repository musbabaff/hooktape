import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, it } from "node:test";

const CLI_PATH = resolve("dist/cli.js");

function runCli(args: string[]): string {
  return execFileSync(process.execPath, [CLI_PATH, ...args], {
    encoding: "utf8",
  });
}

describe("hooktape CLI", () => {
  it("lists built-in providers as JSON", () => {
    const out = runCli(["providers", "--json"]);
    const parsed = JSON.parse(out) as Array<{ id: string }>;
    assert.ok(parsed.some((p) => p.id === "stripe"));
    assert.ok(parsed.some((p) => p.id === "github"));
    assert.ok(parsed.some((p) => p.id === "iyzico"));
  });

  it("performs dry-run send and verifies the generated signature via CLI", () => {
    const dryOut = runCli([
      "send",
      "github",
      "http://localhost:3000/hook",
      "--secret",
      "cli_test_secret",
      "--event",
      "push",
      "--dry-run",
      "--json",
    ]);
    const sent = JSON.parse(dryOut) as {
      payload: string;
      headers: Record<string, string>;
    };
    const sigHeader = sent.headers["X-Hub-Signature-256"];
    assert.ok(sigHeader?.startsWith("sha256="));

    const verifyOut = runCli([
      "verify",
      "github",
      "--secret",
      "cli_test_secret",
      "--payload",
      sent.payload,
      "--header",
      `X-Hub-Signature-256: ${sigHeader}`,
      "--json",
    ]);
    const verified = JSON.parse(verifyOut) as { valid: boolean };
    assert.equal(verified.valid, true);
  });
});
