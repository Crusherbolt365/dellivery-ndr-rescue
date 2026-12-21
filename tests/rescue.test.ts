import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  acknowledge,
  pending,
  receive,
  silence,
  start,
} from "../server/agent.ts";
import { allowed, ist } from "../server/understand.ts";
import { Tms, TmsError, reservation, type Ndr } from "../server/tms.ts";
import { ingest, load, turn, flush } from "../server/service.ts";
process.env.STATE_SECRET = "unique offline test key only " + randomUUID();
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL;
const now = Date.parse("2026-12-14T05:00Z");
const row: Ndr = {
  awb: "DLVTEST1",
  ndr_id: "NDRTEST1",
  brand: "Test",
  reason_code: "CUSTOMER_NOT_REACHABLE",
  attempt_no: 1,
  attempted_at: new Date(now).toISOString(),
  customer: { name: "Sample", phone: "mock", preferred_language: "en" },
  payment_mode: "COD",
  cod_amount: 500,
  items: [],
  address: { city: "Delhi", line1: "", pincode: "" },
};
function fixture() {
  const c = start(row, "test", false, now);
  return {
    c,
    send: (text: string) => receive(c, text, async (p) => p === "110033", now),
  };
}
const nop = async () => {};
test("lost response, 500 and 429 reuse exactly the persisted key and payload", async () => {
  const seen = new Set<string>(),
    waits: number[] = [];
  let deliveries = 0,
    requests = 0;
  const tms = new Tms(
    "test",
    async (_, opts) => {
      const key = (opts!.headers as Record<string, string>)["Idempotency-Key"];
      assert.ok(key);
      const id = key + opts?.body;
      if (!seen.has(id)) {
        deliveries++;
        seen.add(id);
      }
      if (++requests === 1) throw Error("Response dropped after commit");
      if (requests === 2) return new Response("", { status: 500 });
      if (requests === 3)
        return new Response("", {
          status: 429,
          headers: { "Retry-After": "2" },
        });
      return Response.json({ ok: true });
    },
    nop,
    async (n) => {
      waits.push(n);
    },
  );
  await tms.write("A", "reattempt", { slot: "morning" }, "stable");
  assert.equal(deliveries, 1);
  assert.equal(requests, 4);
  assert.ok(waits[2] >= 2000);
});
test("pagination follows next_page, including a non-contiguous page", async () => {
  const tms = new Tms(
    "test",
    async (url) =>
      Response.json(
        String(url).includes("page=1&")
          ? { data: [row], next_page: 4 }
          : { data: [row, row], next_page: null },
      ),
    nop,
    nop,
  );
  const counts = [];
  for await (const page of tms.pages()) counts.push(page.length);
  assert.deepEqual(counts, [1, 2]);
});
test("permanent rejection is surfaced immediately", async () => {
  let calls = 0;
  const t = new Tms(
    "test",
    async () => {
      calls++;
      return new Response("", { status: 422 });
    },
    nop,
    nop,
  );
  await assert.rejects(t.write("X", "rto", {}, "k"), TmsError);
  assert.equal(calls, 1);
});
test("rolling quota blocks the 31st request until the first expires", () => {
  const log: number[] = [];
  for (let i = 0; i < 30; i++) assert.equal(reservation(log, i), 0);
  assert.ok(reservation(log, 31) > 59000);
  assert.equal(reservation(log, 60501), 0);
});
test("IST midnight, Sunday and the inclusive 3 day boundary", () => {
  assert.equal(ist(Date.parse("2026-12-14T18:30Z")), "2026-12-15");
  assert.ok(allowed("2026-12-17", now));
  assert.ok(!allowed("2026-12-18", now));
  assert.ok(!allowed("2026-12-20", now + 4 * 86400000));
});
test("correction invalidates earlier confirmation, repeated yes does not book twice", async () => {
  const { c, send } = fixture();
  await send("tomorrow");
  await send("morning");
  assert.equal(c.commands.length, 0);
  await send("actually evening please");
  await send("yes");
  const cmd = pending(c)!;
  assert.equal(cmd.fields.slot, "evening");
  assert.equal(cmd.fields.date, "2026-12-15");
  acknowledge(c, cmd, now);
  await send("yes");
  assert.equal(c.commands.length, 1);
});
test("expired booking cannot be confirmed", async () => {
  const { c, send } = fixture();
  await send("tomorrow afternoon");
  await receive(c, "yes", async () => true, now + 2 * 86400000);
  assert.equal(c.commands.length, 0);
  assert.equal(c.phase, "collecting");
});
test("bad and unserviceable PINs preserve the address across corrections", async () => {
  const { c, send } = fixture();
  await send("Flat 401, Lake Road, near park, 12345");
  await send("999999");
  assert.equal(c.proposal, undefined);
  await send("110033");
  await send("yes");
  assert.deepEqual(pending(c)?.fields, {
    line1: "Flat 401, Lake Road",
    landmark: "park",
    pincode: "110033",
    city: "Delhi",
  });
});
test("one reminder then desk, no automatic reply under takeover", async () => {
  const { c, send } = fixture();
  for (const mins of [31, 40, 110, 240]) silence(c, now + mins * 60000);
  await send("tomorrow morning");
  assert.equal(c.phase, "desk");
  assert.equal(c.events.filter((e) => e.kind === "agent").length, 2);
});
test("a noisy refusal never grants a benefit or books without confirmation", async () => {
  const { c, send } = fixture();
  await send("give me free delivery or cancel");
  await send("yes");
  assert.equal(c.commands.length, 0);
  await send("I never ordered this");
  assert.equal(c.proposal?.action, "rto");
  await send("No");
  await send("yes");
  assert.equal(c.commands.length, 0);
});
test("unsafe replies close without a shipment change and unrelated questions redirect", async () => {
  const { c, send } = fixture();
  await send("cricket score today?");
  assert.equal(c.decision, "redirect");
  await send("you useless idiots, stop wasting my time");
  assert.equal(c.phase, "closed");
  assert.equal(c.commands.length, 0);
});
test("a negated time never becomes a booking and no phone survives in messages", async () => {
  const { c, send } = fixture();
  await send("Not tomorrow morning, call 9999999999");
  await send("yes");
  assert.equal(c.commands.length, 0);
  assert.ok(!JSON.stringify(c.events).includes("9999999999"));
});
test("offline state permits only one takeover on competing requests", async () => {
  const name = "test-" + randomUUID();
  const [id] = await ingest(name, "key", [row]);
  const r = await Promise.allSettled([
    turn(name, id, "takeover", ""),
    turn(name, id, "takeover", ""),
  ]);
  assert.equal(r.filter((s) => s.status === "fulfilled").length, 1);
});
test("a fresh street change cannot reuse a previous PIN and landmark", async () => {
  const { c, send } = fixture();
  await send("Flat 7, Oak Lane, near school, PIN 110033");
  await send("Actually Flat 12, Hill Road");
  await send("yes");
  assert.equal(c.commands.length, 0);
});
test("Tamil online payment, Hindi script and Hinglish time slots", async () => {
  for (const [text, lang, action] of [
    ["ஆன்லைனில் செலுத்தலாமா?", "ta", "payment-mode"],
    ["कल दोपहर", "hi", "reattempt"],
    ["parso subah", "hinglish", "reattempt"],
  ]) {
    const { c, send } = fixture();
    await send(text);
    assert.equal(c.lang, lang);
    assert.equal(c.proposal?.action, action);
  }
});
test("takeover prevents automation, STOP blocks all cases for the contact, including new ones", async () => {
  const name = "test-" + randomUUID(),
    tms = new Tms("test", async () => Response.json({ ok: true }), nop, nop);
  const [id, b] = await ingest(name, "key", [
    row,
    { ...row, ndr_id: "2", awb: "other" },
  ]);
  await turn(name, id, "takeover", "");
  assert.deepEqual(
    (await turn(name, id, "customer", "tomorrow morning")).messages,
    [],
  );
  await assert.rejects(turn(name, id, "ops", "I promise a discount"));
  await turn(name, id, "ops", "Let me check.");
  const r = await turn(name, id, "customer", "STOP", undefined, tms);
  assert.equal(r.messages.length, 1);
  assert.equal((await turn(name, b, "customer", "hello")).messages.length, 0);
  const [next] = await ingest(name, "key", [{ ...row, ndr_id: "3" }]);
  assert.equal((await load(name)).cases[next].phase, "stopped");
});
test("durable command survives exhausted retries, duplicate input and a fresh client", async () => {
  const name = "test-" + randomUUID(),
    [id] = await ingest(name, "key", [row]);
  await turn(name, id, "customer", "pay online");
  const keys = new Set<string>();
  const fail = new Tms(
    "test",
    async (_, opts) => {
      keys.add((opts!.headers as any)["Idempotency-Key"]);
      throw Error();
    },
    nop,
    nop,
  );
  await turn(name, id, "customer", "yes", "same", fail);
  assert.equal((await load(name)).cases[id].phase, "writing");
  const ok = new Tms(
    "test",
    async (_, opts) => {
      keys.add((opts!.headers as any)["Idempotency-Key"]);
      return Response.json({});
    },
    nop,
    nop,
  );
  await flush(name, id, ok);
  const result = await turn(name, id, "customer", "yes", "same", ok);
  assert.equal(result.c.phase, "resolved");
  assert.equal(keys.size, 1);
  assert.equal(result.c.commands.length, 1);
});
