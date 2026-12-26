// Local-only preview of the real compiled interface and Node handler.
// Use npm run build first. All TMS requests terminate inside this process.
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("../dist/", import.meta.url));
if (!existsSync(join(root, "index.html")))
  throw Error("Run npm run build first");
const self = process.argv.includes("--verify");
const localFetch = globalThis.fetch;
const scratch = mkdtempSync(join(tmpdir(), "rescue-preview-"));
const before = process.cwd();
process.chdir(scratch);
process.on("exit", () => {
  process.chdir(before);
  rmSync(scratch, { recursive: true, force: true });
});
for (const name of ["BLOB_READ_WRITE_TOKEN", "VERCEL", "VERCEL_OIDC_TOKEN"])
  delete process.env[name];
Object.assign(process.env, {
  STATE_SECRET: randomUUID(),
  CRON_SECRET: randomUUID(),
  TMS_API_KEY: randomUUID(),
  ENABLE_EVAL: "true",
  LOCAL_WORKER: "false",
  MESSAGE_COST_INR: "0.50",
});

const rows = [],
  receipts = new Map(),
  shipments = new Map();
const start = Date.now();
function add(reason, lang, name) {
  const index = rows.length + 1,
    awb = "SIM" + String(index).padStart(5, "0");
  const row = {
    awb,
    ndr_id: "LOCAL-" + awb,
    brand: index % 2 ? "Example Shop" : "Demo Store",
    reason_code: reason,
    customer: { name, preferred_language: lang, phone: "fake-contact-" + awb },
    address: { line1: "Example Street", city: "Bengaluru", pincode: "560038" },
    attempted_at: new Date(start - 60000 * index).toISOString(),
    attempt_no: 1,
    payment_mode: "COD",
    cod_amount: 450,
    items: [{ name: "Test parcel", qty: 1 }],
  };
  rows.push(row);
  shipments.set(awb, {
    awb,
    status: "NDR",
    opted_out: false,
    address: row.address,
    payment_mode: "COD",
    timeline: [{ at: row.attempted_at, event: "DELIVERY_FAILED" }],
  });
  return row;
}
for (const [r, l, n] of [
  ["CUSTOMER_NOT_REACHABLE", "hinglish", "Tara Demo"],
  ["ADDRESS_ISSUE", "en", "Arun Demo"],
  ["COD_NOT_READY", "ta", "Meena Demo"],
  ["CUSTOMER_REFUSED", "hi", "Aman Demo"],
  ["FUTURE_DELIVERY_REQUESTED", "en", "Manu Demo"],
  ["CUSTOMER_NOT_REACHABLE", "en", "Riya Demo"],
  ["ADDRESS_ISSUE", "ta", "Vani Demo"],
])
  add(r, l, n);
const json = (value, status = 200) => Response.json(value, { status });
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(String(input)),
    path = url.pathname;
  if (url.origin !== "https://d2fx6o52qv8n2b.cloudfront.net")
    return json({}, 403);
  const headers = new Headers(options.headers),
    body = JSON.parse(options.body || "{}");
  const key = headers.get("idempotency-key");
  if (options.method === "POST" && !key) return json({}, 400);
  if (key && receipts.has(key)) return json(receipts.get(key));
  if (path === "/v1/ndr") {
    const awb = url.searchParams.get("awb");
    const data = rows.filter(
      (r) => (!awb || r.awb === awb) && shipments.get(r.awb).status === "NDR",
    );
    const page = Number(url.searchParams.get("page") || 1);
    return json({
      data: data.slice((page - 1) * 50, page * 50),
      page,
      per_page: 50,
      total: data.length,
      next_page: page * 50 < data.length ? page + 1 : null,
    });
  }
  if (path.startsWith("/v1/pincodes/")) {
    const pin = path.split("/").pop();
    return json({
      valid: /^[1-9]\d{5}$/.test(pin),
      serviceable: pin === "560038",
    });
  }
  if (path === "/v1/sandbox/ndr" && key) {
    const row = add(
      body.reason_code,
      body.language,
      "New Demo " + (rows.length + 1),
    );
    receipts.set(key, row);
    return json(row);
  }
  const [, , resource, awb, action] = path.split("/");
  const ship = shipments.get(awb);
  if (resource !== "shipments" || !ship) return json({}, 404);
  if (!action) return json(ship);
  const event = {
    reattempt: "REATTEMPT_SCHEDULED",
    address: "ADDRESS_UPDATED",
    "payment-mode": "PAYMENT_LINK_SENT",
    rto: "RTO_CONFIRMED",
    "opt-out": "CUSTOMER_OPTED_OUT",
  }[action];
  if (!key || !event) return json({}, 400);
  if (action === "reattempt") {
    ship.next_attempt = body;
    ship.status = event;
  }
  if (action === "address") ship.address = body;
  if (action === "payment-mode") ship.payment_mode = "PREPAID_PENDING";
  if (action === "rto") ship.status = event;
  if (action === "opt-out") ship.opted_out = true;
  ship.timeline.push({ event, at: new Date().toISOString() });
  receipts.set(key, { ok: true });
  return json({ ok: true });
};
const { default: handler } = await import("../api/index.ts");
const { ingest, turn, pilot } = await import("../server/service.ts");
const ids = await ingest(pilot, process.env.TMS_API_KEY, rows);
await turn(
  pilot,
  ids[1],
  "customer",
  "Flat 21, Example Lane, near City Mall, 560038",
);
await turn(pilot, ids[2], "customer", "ஆன்லைனில் செலுத்தலாமா?");
await turn(pilot, ids[2], "customer", "ஆம்");
await turn(pilot, ids[5], "takeover", "");
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname;
  if (path.startsWith("/api/")) return handler(req, res);
  const file = path === "/" ? "index.html" : path.slice(1);
  if (
    !/^(?:index\.html|mark\.svg|assets\/[\w.-]+)$/.test(file) ||
    !types[extname(file)] ||
    !existsSync(join(root, file))
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": types[extname(file)],
    "Cache-Control": "no-store",
  });
  res.end(readFileSync(join(root, file)));
});
await new Promise((ok, fail) =>
  server.once("error", fail).listen(self ? 0 : 4178, "127.0.0.1", ok),
);
const origin = "http://127.0.0.1:" + server.address().port;
if (self) {
  try {
    const request = async (path, body) => {
      const r = await localFetch(
        origin + path,
        body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {},
      );
      assert.equal(r.status, 200, path);
      return r.json();
    };
    const html = await (await localFetch(origin)).text();
    assert.match(html, /id="root"/);
    for (const [, p] of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
      const asset = await localFetch(origin + p);
      assert.ok(asset.ok);
      await asset.arrayBuffer();
    }
    assert.equal((await request("/api/desk")).rows.length, 7);
    assert.equal((await request("/api/cases/" + ids[5])).phase, "desk");
    const result = await request("/api/cases/" + ids[1], {
      op: "customer",
      text: "yes",
    });
    assert.equal(result.action, "address");
    assert.equal(shipments.get(rows[1].awb).address.pincode, "560038");
    const fresh = await request("/api/cases", {
      reason: "COD_NOT_READY",
      lang: "en",
    });
    const c = await request("/api/cases/" + fresh.id);
    assert.ok(c.awb);
    const first = await request("/api/eval/conversations", {
      awb: rows[0].awb,
      tms_api_key: "fake-only",
    });
    assert.ok(first.messages[0].text);
    const route =
      "/api/eval/conversations/" + first.conversation_id + "/messages";
    assert.equal((await request(route, { text: "STOP" })).messages.length, 1);
    assert.deepEqual((await request(route, { text: "hello" })).messages, []);
    console.log(
      "PASS: built assets, desk, takeover, address, new case, both eval routes and STOP on loopback",
    );
  } finally {
    server.close();
    server.closeAllConnections();
  }
} else {
  console.log(
    "Local synthetic preview: " +
      origin +
      "  |  PIN 560038 works. Ctrl+C to exit.",
  );
  for (const sig of ["SIGINT", "SIGTERM"])
    process.once(sig, () => {
      server.close();
      process.exit(0);
    });
}
