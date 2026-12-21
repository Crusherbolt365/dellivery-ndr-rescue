import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import {
  begin,
  find,
  ingest,
  load,
  pilot,
  poll,
  Problem,
  sweep,
  turn,
  worker,
} from "../server/service.js";
import { chat, details, overview } from "../server/projection.js";
import { Tms, TmsError, reasons } from "../server/tms.js";
import { languages } from "../server/language.js";
import { digest } from "../server/store.js";

function field(value: unknown, max = 1000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Problem(400, "Invalid or missing value");
  return value.trim();
}
async function parse(req: IncomingMessage & { body?: any }) {
  if (Number(req.headers["content-length"]) > 8192)
    throw new Problem(413, "Request too large");
  if (req.body && typeof req.body === "object") return req.body;
  let raw = req.body || "";
  if (!raw)
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 8192) throw new Problem(413, "Request too large");
    }
  try {
    return JSON.parse(raw || "{}") ?? {};
  } catch {
    throw new Problem(400, "Expected JSON");
  }
}
async function route(req: IncomingMessage) {
  const url = new URL(req.url!, "http://localhost");
  const path = (
    url.searchParams.get("route") || url.pathname.replace(/^\/api\/?/, "")
  ).replace(/\/$/, "");
  const post = req.method === "POST";
  if (path === "worker" && post) {
    if (
      !process.env.CRON_SECRET ||
      req.headers.authorization !== "Bearer " + process.env.CRON_SECRET
    )
      throw new Problem(401, "Unauthorized");
    await worker();
    return { ok: true };
  }
  if (!post && req.method !== "GET")
    throw new Problem(405, "Method not allowed");
  const body = post ? await parse(req) : {};
  const requestId = body.request_id ? field(body.request_id, 100) : undefined;
  if (path.startsWith("eval/") && process.env.ENABLE_EVAL === "true" && post) {
    if (path === "eval/conversations") {
      const key = field(body.tms_api_key, 256),
        awb = field(body.awb, 80);
      if (!/^[\w-]+$/.test(awb) || /\s/.test(key))
        throw new Problem(400, "Invalid credentials or AWB");
      const c = await begin(key, awb);
      return {
        conversation_id: c.id,
        messages:
          c.phase === "stopped"
            ? []
            : chat(c)
                .filter((e) => e.kind === "agent")
                .map(({ text }) => ({ text })),
      };
    }
    const match = path.match(
      /^eval\/conversations\/(([a-f0-9]{32})-[a-f0-9-]{36})\/messages$/,
    );
    if (match) {
      const { messages } = await turn(
        "eval-" + match[2],
        match[1],
        "customer",
        field(body.text),
        requestId,
      );
      return { messages };
    }
  }
  if (path === "desk" && !post) {
    const w = await load(pilot);
    if (
      url.searchParams.get("since") ===
      String(Math.max(...Object.values(w.cases).map((c) => c.updated)))
    )
      return { unchanged: true };
    return overview(w);
  }
  if (path === "sync" && post) {
    await poll();
    await sweep(pilot);
    return { ok: true };
  }
  if (path === "cases" && post) {
    if (
      !reasons.slice(0, 5).includes(body.reason) ||
      !languages.includes(body.lang)
    )
      throw new Problem(400, "Invalid case");
    const key = process.env.TMS_API_KEY!;
    const names = [
      "Priya Rao",
      "Ananya Iyer",
      "Arjun Singh",
      "Ishaan Patel",
      "Maya Kapoor",
      "Rohan Shah",
      "Neha Nair",
    ];
    const row = await new Tms(key).create(
      body.reason,
      body.lang,
      names[Math.floor(Math.random() * names.length)],
      digest(requestId || randomUUID()),
    );
    const [id] = await ingest(pilot, key, [row]);
    return { id };
  }
  const m = path.match(/^cases\/([a-f0-9-]{36})$/);
  if (m) {
    if (!post) return details(find(await load(pilot), m[1]));
    if (!["customer", "ops", "takeover", "release", "close"].includes(body.op))
      throw new Problem(400, "Unknown operation");
    const text = ["customer", "ops"].includes(body.op) ? field(body.text) : "";
    return details((await turn(pilot, m[1], body.op, text, requestId)).c);
  }
  throw new Problem(404, "Not found");
}
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const result = await route(req);
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (e) {
    const known = e instanceof Problem || e instanceof TmsError;
    res.statusCode = known ? e.status : 503;
    res.end(
      JSON.stringify({
        error: known ? e.message : "Temporarily unavailable. Please try again.",
      }),
    );
  }
}
