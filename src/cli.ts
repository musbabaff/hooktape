#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { getProvider, listProviders } from "./providers/index.js";
import { replayCapture, sendWebhook, verifyWebhook } from "./sender.js";
import { diffCaptures, loadTape } from "./store.js";
import { startStudio } from "./studio.js";

const VERSION = "0.1.0";

function printHelp(): void {
  console.log(`hooktape v${VERSION} — Zero-dependency local webhook studio, signer & replay CLI

Usage:
  hooktape studio [options]                   Start local capture server & web UI
  hooktape send <provider> <url> [options]    Generate & send a genuinely signed webhook
  hooktape verify <provider> [options]        Verify a webhook signature from payload & headers
  hooktape replay <tape.json> <url> [options] Replay captured webhooks to a target URL
  hooktape diff <tapeA.json> <tapeB.json>     Structurally diff two captured webhooks
  hooktape providers [id]                     List supported providers and sample events
  hooktape init                               Create a .hooktape.json config template

Common options:
  --secret <value>        Signing secret (or HOOKTAPE_SECRET env var)
  --event <name>          Sample event name to send
  --payload <file|json>   Custom payload file path or raw JSON string
  --header <Key:Value>    Extra header (repeatable)
  --dry-run               Print signed headers & payload without sending HTTP request
  --json                  Output machine-readable JSON
  -h, --help              Show help
  -v, --version           Show version
`);
}

interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean | string[]>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean | string[]> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") {
      flags.help = true;
    } else if (arg === "-v" || arg === "--version") {
      flags.version = true;
    } else if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      let key: string;
      let val: string | boolean;
      if (eq !== -1) {
        key = arg.slice(2, eq);
        val = arg.slice(eq + 1);
      } else {
        key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("-")) {
          val = next;
          i += 1;
        } else {
          val = true;
        }
      }
      const existing = flags[key];
      if (key === "header") {
        const list = Array.isArray(existing) ? existing : [];
        if (typeof val === "string") list.push(val);
        flags[key] = list;
      } else {
        flags[key] = val;
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function parseHeaderFlags(raw: string | boolean | string[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  for (const item of list) {
    const idx = item.indexOf(":");
    if (idx === -1) continue;
    out[item.slice(0, idx).trim()] = item.slice(idx + 1).trim();
  }
  return out;
}

function loadPayloadArg(arg: string | boolean | string[] | undefined): string | undefined {
  if (typeof arg !== "string") return undefined;
  if (existsSync(arg)) {
    return readFileSync(arg, "utf8");
  }
  return arg;
}

function asString(val: string | boolean | string[] | undefined): string | undefined {
  return typeof val === "string" ? val : undefined;
}

async function main(): Promise<void> {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  if (flags.version) {
    console.log(VERSION);
    return;
  }
  if (flags.help || positionals.length === 0) {
    printHelp();
    return;
  }

  const command = positionals[0]!;
  const jsonOut = flags.json === true;

  if (command === "providers") {
    const targetId = positionals[1];
    if (targetId) {
      const provider = getProvider(targetId);
      if (!provider) {
        console.error(`Unknown provider: ${targetId}`);
        process.exitCode = 1;
        return;
      }
      if (jsonOut) {
        console.log(JSON.stringify(provider, null, 2));
        return;
      }
      console.log(`${provider.displayName} (${provider.id})`);
      console.log(`  Header : ${provider.signatureHeader}`);
      console.log(`  Docs   : ${provider.docsUrl}`);
      console.log(`  Events :`);
      for (const ev of provider.events) {
        console.log(`    - ${ev.name}: ${ev.description}`);
      }
      return;
    }
    const providers = listProviders();
    if (jsonOut) {
      console.log(
        JSON.stringify(
          providers.map((p) => ({
            id: p.id,
            displayName: p.displayName,
            signatureHeader: p.signatureHeader,
            events: p.events.map((e) => e.name),
          })),
          null,
          2,
        ),
      );
      return;
    }
    console.log("Supported webhook providers:\n");
    for (const p of providers) {
      console.log(
        `  ${p.id.padEnd(20)} ${p.signatureHeader.padEnd(26)} (${p.events.map((e) => e.name).join(", ")})`,
      );
    }
    return;
  }

  if (command === "init") {
    const target = ".hooktape.json";
    if (existsSync(target) && flags.force !== true) {
      console.error(`${target} already exists. Pass --force to overwrite.`);
      process.exitCode = 1;
      return;
    }
    const template = {
      port: 4040,
      forwardUrl: "http://localhost:3000/api/webhooks",
      tapeFile: ".hooktape/dev.tape.json",
      defaultProvider: "stripe",
    };
    writeFileSync(target, `${JSON.stringify(template, null, 2)}\n`, "utf8");
    console.log(`Created ${target}`);
    return;
  }

  if (command === "send") {
    const providerId = positionals[1];
    const url = positionals[2];
    if (!providerId || !url) {
      console.error("Usage: hooktape send <provider> <url> [--event <name>] [--secret <key>] [--dry-run]");
      process.exitCode = 1;
      return;
    }
    const secret = asString(flags.secret) ?? process.env.HOOKTAPE_SECRET ?? "whsec_hooktape_dev_secret";
    const result = await sendWebhook({
      providerId,
      url,
      secret,
      event: asString(flags.event),
      payload: loadPayloadArg(flags.payload),
      extraHeaders: parseHeaderFlags(flags.header),
      dryRun: flags["dry-run"] === true,
    });
    if (jsonOut) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    if (result.dryRun) {
      console.log(`[dry-run] ${result.provider} (${result.event}) -> ${result.url}`);
      console.log("Headers:", JSON.stringify(result.headers, null, 2));
      console.log("Payload:", result.payload);
      return;
    }
    console.log(
      `${result.ok ? "OK" : "FAIL"} ${result.status} | ${result.provider}:${result.event} -> ${result.url} (${result.durationMs}ms)`,
    );
    if (!result.ok) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === "verify") {
    const providerId = positionals[1];
    const secret = asString(flags.secret) ?? process.env.HOOKTAPE_SECRET;
    const payload = loadPayloadArg(flags.payload);
    if (!providerId || !secret || payload === undefined) {
      console.error(
        "Usage: hooktape verify <provider> --secret <key> --payload <file|json> --header <K:V>",
      );
      process.exitCode = 1;
      return;
    }
    const tolerance = asString(flags.tolerance) ? Number(asString(flags.tolerance)) : 300;
    const result = verifyWebhook({
      providerId,
      secret,
      payload,
      headers: parseHeaderFlags(flags.header),
      toleranceSeconds: tolerance,
      url: asString(flags.url),
    });
    if (jsonOut) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.valid) {
      console.log(`VALID (${providerId}, scheme=${result.scheme ?? "default"})`);
    } else {
      console.error(`INVALID (${providerId}): ${result.reason ?? "Signature mismatch"}`);
    }
    if (!result.valid) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === "replay") {
    const tapeFile = positionals[1];
    const targetUrl = positionals[2];
    if (!tapeFile || !targetUrl) {
      console.error(
        "Usage: hooktape replay <tape.json> <targetUrl> [--index <n>] [--resign <provider> --secret <key>]",
      );
      process.exitCode = 1;
      return;
    }
    const doc = loadTape(tapeFile);
    const indexFlag = asString(flags.index);
    const selected =
      indexFlag !== undefined
        ? [doc.captures[Number(indexFlag)]].filter((x): x is NonNullable<typeof x> => Boolean(x))
        : doc.captures;

    if (selected.length === 0) {
      console.error("No captures found to replay.");
      process.exitCode = 1;
      return;
    }

    const delayMs = asString(flags.delay) ? Number(asString(flags.delay)) : 0;
    const results = [];
    for (const cap of selected) {
      const r = await replayCapture(cap, {
        targetUrl,
        resignProvider: asString(flags.resign),
        resignSecret: asString(flags.secret) ?? process.env.HOOKTAPE_SECRET,
      });
      results.push(r);
      if (!jsonOut) {
        console.log(`${r.ok ? "OK" : "FAIL"} ${r.status} | ${r.captureId} -> ${r.targetUrl} (${r.durationMs}ms)`);
      }
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    if (jsonOut) {
      console.log(JSON.stringify(results, null, 2));
    }
    if (results.some((r) => !r.ok)) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === "diff") {
    const fileA = positionals[1];
    const fileB = positionals[2];
    if (!fileA || !fileB) {
      console.error("Usage: hooktape diff <tapeA.json> <tapeB.json> [--index-a 0] [--index-b 0]");
      process.exitCode = 1;
      return;
    }
    const docA = loadTape(fileA);
    const docB = loadTape(fileB);
    const capA = docA.captures[Number(asString(flags["index-a"]) ?? "0")];
    const capB = docB.captures[Number(asString(flags["index-b"]) ?? "0")];
    if (!capA || !capB) {
      console.error("Capture index out of range.");
      process.exitCode = 1;
      return;
    }
    const diff = diffCaptures(capA, capB);
    console.log(JSON.stringify(diff, null, 2));
    return;
  }

  if (command === "studio") {
    const port = asString(flags.port) ? Number(asString(flags.port)) : 4040;
    const handle = await startStudio({
      port,
      host: asString(flags.host) ?? "127.0.0.1",
      forwardUrl: asString(flags.forward),
      tapeFile: asString(flags.tape),
      verifyProvider: asString(flags.provider),
      verifySecret: asString(flags.secret) ?? process.env.HOOKTAPE_SECRET,
      onCapture: (cap) => {
        const prov = cap.detectedProvider ?? "generic";
        const sig = cap.verification ? (cap.verification.valid ? " [sig:OK]" : " [sig:FAIL]") : "";
        console.log(`[${cap.receivedAt}] ${cap.method} ${cap.path} (${prov})${sig} id=${cap.id}`);
      },
    });
    console.log(`hooktape studio listening on ${handle.url}`);
    console.log(`  Inspector UI : ${handle.studioUrl}`);
    if (asString(flags.forward)) {
      console.log(`  Forwarding   : ${asString(flags.forward)}`);
    }
    if (asString(flags.tape)) {
      console.log(`  Tape file    : ${asString(flags.tape)}`);
    }
    const shutdown = async () => {
      await handle.close();
      process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
