import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomId } from "./crypto.js";
import { detectProviderFromHeaders, getProvider } from "./providers/index.js";
import { replayCapture } from "./sender.js";
import { TapeStore } from "./store.js";
import type { CapturedWebhook } from "./types.js";

export interface StudioOptions {
  readonly port?: number;
  readonly host?: string;
  readonly forwardUrl?: string;
  readonly tapeFile?: string;
  readonly verifyProvider?: string;
  readonly verifySecret?: string;
  readonly onCapture?: (capture: CapturedWebhook) => void;
}

export interface StudioHandle {
  readonly server: Server;
  readonly port: number;
  readonly url: string;
  readonly studioUrl: string;
  readonly store: TapeStore;
  close(): Promise<void>;
}

function readBody(req: IncomingMessage, maxBytes = 5 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload exceeds 5MB capture limit"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function renderStudioHtml(defaultForwardUrl: string): string {
  const safeForward = defaultForwardUrl.replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>hooktape studio</title>
<style>
  :root { --bg:#0b0e14; --panel:#121722; --border:#232b3b; --text:#e6edf3; --muted:#8b949e; --accent:#58a6ff; --ok:#3fb950; --bad:#f85149; --warn:#d29922; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--text); display:flex; flex-direction:column; height:100vh; }
  header { padding:12px 18px; border-bottom:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; gap:12px; background:var(--panel); }
  .brand { font-weight:700; letter-spacing:-0.02em; display:flex; align-items:center; gap:8px; }
  .pill { font-size:12px; padding:2px 8px; border-radius:999px; background:#1c2536; color:var(--accent); border:1px solid var(--border); }
  .ok { color:var(--ok); border-color:rgba(63,185,80,.35); background:rgba(63,185,80,.1); }
  .bad { color:var(--bad); border-color:rgba(248,81,73,.35); background:rgba(248,81,73,.1); }
  main { flex:1; display:grid; grid-template-columns:340px 1fr; min-height:0; }
  aside { border-right:1px solid var(--border); overflow-y:auto; }
  .item { padding:12px 14px; border-bottom:1px solid var(--border); cursor:pointer; }
  .item:hover, .item.active { background:#161d2b; }
  .item-top { display:flex; justify-content:space-between; font-size:13px; font-weight:600; }
  .item-sub { font-size:12px; color:var(--muted); margin-top:4px; display:flex; justify-content:space-between; }
  section { padding:18px; overflow-y:auto; display:flex; flex-direction:column; gap:16px; }
  .card { background:var(--panel); border:1px solid var(--border); border-radius:10px; padding:14px; }
  h3 { margin:0 0 10px 0; font-size:13px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); }
  pre { margin:0; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12.5px; line-height:1.5; white-space:pre-wrap; word-break:break-word; }
  .controls { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  input { background:var(--bg); border:1px solid var(--border); color:var(--text); padding:7px 10px; border-radius:6px; min-width:260px; font-size:13px; }
  button { background:var(--accent); color:#08101c; border:0; border-radius:6px; padding:7px 12px; font-weight:600; cursor:pointer; font-size:13px; }
  button.secondary { background:#1f293d; color:var(--text); border:1px solid var(--border); }
  table { width:100%; border-collapse:collapse; font-size:12.5px; font-family:ui-monospace,monospace; }
  td { padding:5px 8px; border-bottom:1px solid var(--border); vertical-align:top; }
  td:first-child { color:var(--accent); width:220px; }
  .empty { color:var(--muted); padding:32px; text-align:center; }
</style>
</head>
<body>
<header>
  <div class="brand">hooktape studio <span class="pill" id="count">0 captures</span></div>
  <div class="controls">
    <input id="replayUrl" placeholder="http://localhost:3000/api/webhooks" value="${safeForward}" />
    <button class="secondary" onclick="clearAll()">Clear</button>
  </div>
</header>
<main>
  <aside id="list"><div class="empty">Send any POST request to this host to inspect it live.</div></aside>
  <section id="detail"><div class="empty">Select a captured webhook on the left.</div></section>
</main>
<script>
let captures = [];
let selectedId = null;

function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function prettyBody(body) {
  try { return JSON.stringify(JSON.parse(body), null, 2); } catch { return body; }
}

function renderList() {
  document.getElementById('count').textContent = captures.length + ' captures';
  const el = document.getElementById('list');
  if (!captures.length) {
    el.innerHTML = '<div class="empty">Send any POST request to this host to inspect it live.</div>';
    return;
  }
  el.innerHTML = captures.slice().reverse().map(c => {
    const active = c.id === selectedId ? ' active' : '';
    const prov = c.detectedProvider ? '<span class="pill">' + esc(c.detectedProvider) + '</span>' : '';
    const badge = c.verification ? (c.verification.valid ? '<span class="pill ok">valid sig</span>' : '<span class="pill bad">invalid sig</span>') : '';
    return '<div class="item' + active + '" onclick="selectItem(\\'' + c.id + '\\')">' +
      '<div class="item-top"><span>' + esc(c.method) + ' ' + esc(c.path) + '</span>' + prov + '</div>' +
      '<div class="item-sub"><span>' + new Date(c.receivedAt).toLocaleTimeString() + '</span>' + badge + '</div>' +
    '</div>';
  }).join('');
}

function selectItem(id) {
  selectedId = id;
  renderList();
  const c = captures.find(x => x.id === id);
  const el = document.getElementById('detail');
  if (!c) { el.innerHTML = '<div class="empty">Select a captured webhook.</div>'; return; }
  const rows = Object.entries(c.headers).map(([k,v]) => '<tr><td>' + esc(k) + '</td><td>' + esc(v) + '</td></tr>').join('');
  const fwd = c.forwarded ? '<div class="card"><h3>Forward Result</h3><pre>' + esc(JSON.stringify(c.forwarded, null, 2)) + '</pre></div>' : '';
  el.innerHTML =
    '<div class="card"><div class="controls">' +
      '<strong>' + esc(c.method) + ' ' + esc(c.path) + '</strong>' +
      '<span class="pill">' + esc(c.id) + '</span>' +
      '<button onclick="replaySelected()">Replay to Target URL</button>' +
      '<button class="secondary" onclick="copyCurl()">Copy cURL</button>' +
      '<span id="replayStatus" class="pill" style="display:none"></span>' +
    '</div></div>' +
    fwd +
    '<div class="card"><h3>Payload</h3><pre>' + esc(prettyBody(c.body)) + '</pre></div>' +
    '<div class="card"><h3>Headers</h3><table>' + rows + '</table></div>';
}

async function replaySelected() {
  const url = document.getElementById('replayUrl').value.trim();
  if (!url || !selectedId) return alert('Enter a replay target URL first.');
  const badge = document.getElementById('replayStatus');
  badge.style.display = 'inline-block';
  badge.textContent = 'Replaying...';
  const res = await fetch('/_studio/api/replay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: selectedId, targetUrl: url })
  });
  const data = await res.json();
  badge.className = 'pill ' + (data.ok ? 'ok' : 'bad');
  badge.textContent = data.error ? data.error : ('HTTP ' + data.status + ' (' + data.durationMs + 'ms)');
}

function copyCurl() {
  const c = captures.find(x => x.id === selectedId);
  if (!c) return;
  const target = document.getElementById('replayUrl').value.trim() || (location.origin + c.path);
  const hdrs = Object.entries(c.headers)
    .filter(([k]) => !['host','content-length','connection'].includes(k.toLowerCase()))
    .map(([k,v]) => '-H ' + JSON.stringify(k + ': ' + v)).join(' ');
  const cmd = 'curl -X ' + c.method + ' ' + JSON.stringify(target) + ' ' + hdrs + ' -d ' + JSON.stringify(c.body);
  navigator.clipboard.writeText(cmd);
}

async function clearAll() {
  await fetch('/_studio/api/captures', { method: 'DELETE' });
  captures = [];
  selectedId = null;
  renderList();
  document.getElementById('detail').innerHTML = '<div class="empty">Cleared.</div>';
}

async function boot() {
  const res = await fetch('/_studio/api/captures');
  captures = await res.json();
  renderList();
  if (captures.length) selectItem(captures[captures.length - 1].id);
  const es = new EventSource('/_studio/api/events');
  es.onmessage = (ev) => {
    const item = JSON.parse(ev.data);
    captures.push(item);
    renderList();
    if (!selectedId) selectItem(item.id);
  };
}
boot();
</script>
</body>
</html>`;
}

export async function startStudio(options: StudioOptions = {}): Promise<StudioHandle> {
  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? 4040;
  const store = new TapeStore(options.tapeFile);
  const sseClients = new Set<ServerResponse>();

  const server = createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? "/", `http://${host}`);

    if (reqUrl.pathname === "/_studio" || reqUrl.pathname === "/_studio/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderStudioHtml(options.forwardUrl ?? ""));
      return;
    }

    if (reqUrl.pathname === "/_studio/api/captures" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(store.list()));
      return;
    }

    if (reqUrl.pathname === "/_studio/api/captures" && req.method === "DELETE") {
      store.clear();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ cleared: true }));
      return;
    }

    if (reqUrl.pathname === "/_studio/api/events" && req.method === "GET") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    if (reqUrl.pathname === "/_studio/api/replay" && req.method === "POST") {
      try {
        const raw = await readBody(req);
        const body = JSON.parse(raw) as { id?: string; targetUrl?: string };
        const found = body.id ? store.get(body.id) : undefined;
        if (!found || !body.targetUrl) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Missing capture id or targetUrl" }));
          return;
        }
        const result = await replayCapture(found, { targetUrl: body.targetUrl });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
      }
      return;
    }

    try {
      const body = await readBody(req);
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") headers[k] = v;
        else if (Array.isArray(v)) headers[k] = v.join(", ");
      }
      const query: Record<string, string> = {};
      reqUrl.searchParams.forEach((v, k) => {
        query[k] = v;
      });

      const detectedProvider = options.verifyProvider ?? detectProviderFromHeaders(headers);
      let verification: CapturedWebhook["verification"];
      if (detectedProvider && options.verifySecret) {
        const prov = getProvider(detectedProvider);
        if (prov) {
          verification = prov.verify({
            payload: body,
            secret: options.verifySecret,
            headers,
            url: reqUrl.toString(),
          });
        }
      }

      const capture: CapturedWebhook = {
        id: randomId("cap"),
        receivedAt: new Date().toISOString(),
        method: req.method ?? "POST",
        path: reqUrl.pathname,
        query,
        headers,
        body,
        contentType: headers["content-type"] ?? "application/octet-stream",
        detectedProvider,
        verification,
      };

      let finalCapture = capture;
      let responseStatus = 200;
      let responseBody = JSON.stringify({ received: true, id: capture.id, detectedProvider, verification });

      if (options.forwardUrl) {
        try {
          const fwd = await replayCapture(capture, { targetUrl: options.forwardUrl });
          finalCapture = {
            ...capture,
            forwarded: {
              targetUrl: options.forwardUrl,
              status: fwd.status,
              durationMs: fwd.durationMs,
              responseBody: fwd.responseBody.slice(0, 4096),
            },
          };
          responseStatus = fwd.status;
          responseBody = fwd.responseBody;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          finalCapture = {
            ...capture,
            forwarded: {
              targetUrl: options.forwardUrl,
              status: 502,
              durationMs: 0,
              responseBody: "",
              error: message,
            },
          };
          responseStatus = 502;
          responseBody = JSON.stringify({ error: "Forwarding failed", detail: message });
        }
      }

      store.append(finalCapture);
      options.onCapture?.(finalCapture);
      const serialized = `data: ${JSON.stringify(finalCapture)}\n\n`;
      for (const client of sseClients) {
        client.write(serialized);
      }

      res.writeHead(responseStatus, {
        "Content-Type": options.forwardUrl ? "text/plain; charset=utf-8" : "application/json",
        "X-Hooktape-Capture-Id": finalCapture.id,
      });
      res.end(responseBody);
    } catch (err) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : requestedPort;
  const baseUrl = `http://${host}:${actualPort}`;

  return {
    server,
    port: actualPort,
    url: baseUrl,
    studioUrl: `${baseUrl}/_studio`,
    store,
    close: () =>
      new Promise<void>((resolve, reject) => {
        for (const client of sseClients) {
          client.end();
        }
        sseClients.clear();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
