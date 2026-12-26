import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  start,
  receive,
  pending,
  silence,
  acknowledge,
} from "../server/agent.ts";
import { ingest, load, turn, flush } from "../server/service.ts";
import { overview } from "../server/projection.ts";
import { TmsError } from "../server/tms.ts";
import { ist } from "../server/understand.ts";
const base = process.cwd(),
  scratch = mkdtempSync(join(tmpdir(), "rescue-checks-"));
process.chdir(scratch);
process.on("exit", () => {
  process.chdir(base);
  rmSync(scratch, { recursive: true, force: true });
});
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL;
process.env.STATE_SECRET = randomUUID();
globalThis.fetch = async () => {
  throw Error("Offline checks do not use network calls");
};
const now = Date.parse("2026-12-14T05:30:00Z"); // Monday at 11:00 IST
const row = {
  awb: "TEST01",
  ndr_id: "CASE01",
  brand: "Example Shop",
  reason_code: "CUSTOMER_NOT_REACHABLE",
  attempt_no: 1,
  attempted_at: new Date(now - 600000).toISOString(),
  payment_mode: "COD",
  cod_amount: 490,
  customer: {
    name: "Sample",
    phone: "fake-synthetic",
    preferred_language: "en",
  },
  address: { city: "Bengaluru", line1: "", pincode: "" },
  items: [],
};
function scenario(reason = "CUSTOMER_NOT_REACHABLE", lang = "en") {
  const c = start(
    {
      ...row,
      reason_code: reason,
      customer: { ...row.customer, preferred_language: lang },
    },
    "unit",
    false,
    now,
  );
  const lookups = [];
  const say = async (text, when = now) =>
    receive(
      c,
      text,
      async (pin) => {
        lookups.push(pin);
        return pin === "560038";
      },
      when,
    );
  return { c, say, lookups };
}
const summary = (c) =>
  overview({ key: "fake", cases: { [c.id]: c }, cursor: 1, blocked: [] });
async function workspace() {
  const name = "test-" + randomUUID();
  const [id] = await ingest(name, "fake", [row]);
  return { name, id };
}
test("L01 | two different dates require clarification, even if the next input is yes", async () => {
  const { c, say } = scenario();
  await say("Today or tomorrow evening");
  assert.equal(c.proposal, undefined);
  await say("yes");
  assert.equal(c.commands.length, 0);
});
test("L02 | Hinglish slot correction keeps the date and replaces the slot", async () => {
  const { c, say } = scenario();
  await say("kal shaam");
  await say("subah");
  assert.equal(c.commands.length, 0);
  await say("haan");
  assert.equal(pending(c)?.fields.date, ist(now, 1));
  assert.equal(pending(c)?.fields.slot, "morning");
});
test("L03 | a Tamil customer rejecting a time has not refused the parcel", async () => {
  const { c, say } = scenario("FUTURE_DELIVERY_REQUESTED", "ta");
  await say("நாளை காலை வேண்டாம், மாலை வேண்டும்");
  assert.notEqual(c.proposal?.action, "rto");
  assert.equal(c.commands.length, 0);
});
test("L04 | Hindi digits are valid PIN input, with a mocked PIN lookup before confirmation", async () => {
  const { c, say, lookups } = scenario("ADDRESS_ISSUE", "hi");
  await say("Flat 8, Lake Road, near Example Park, पिनकोड ५६००३८");
  assert.deepEqual(lookups, ["560038"]);
  assert.equal(c.proposal?.fields.pincode, "560038");
  assert.equal(c.commands.length, 0);
  await say("हाँ");
  assert.equal(pending(c)?.action, "address");
});
test("L05 | a bus stop is a landmark, not an unsubscribe request", async () => {
  const { c, say } = scenario("ADDRESS_ISSUE");
  await say("Flat 8, Lake Road, PIN 560038, near bus stop");
  assert.notEqual(c.phase, "stopped");
  assert.equal(c.proposal?.fields.landmark, "bus stop");
  assert.equal(c.commands.length, 0);
});
test("L06 | two candidate PINs must not be silently reduced to the first", async () => {
  const { c, say } = scenario("ADDRESS_ISSUE");
  await say("Flat 8, Lake Road, near City Mall, PIN 560038 or 560039");
  assert.equal(c.proposal, undefined);
  await say("yes");
  assert.equal(c.commands.length, 0);
});
test("PIN clarification preserves the unambiguous numbered street and landmark", async () => {
  const { c, say, lookups } = scenario("ADDRESS_ISSUE");
  await say("Flat 8, Lake Road, near City Mall, PIN 560038 or 560039");
  assert.deepEqual(lookups, []);
  await say("560038");
  assert.deepEqual(lookups, ["560038"]);
  assert.equal(c.commands.length, 0);
  await say("yes");
  assert.deepEqual(pending(c)?.fields, {
    line1: "Flat 8, Lake Road",
    landmark: "City Mall",
    city: "Bengaluru",
    pincode: "560038",
  });
});
test("L07 | an unavailable PIN followed by a correction preserves the address", async () => {
  const { c, say, lookups } = scenario("ADDRESS_ISSUE");
  await say("Flat 8, Lake Road, near City Mall, PIN 999999");
  assert.equal(c.proposal, undefined);
  await say("560038");
  assert.deepEqual(lookups, ["999999", "560038"]);
  await say("yes");
  assert.deepEqual(pending(c)?.fields, {
    line1: "Flat 8, Lake Road",
    landmark: "City Mall",
    pincode: "560038",
    city: "Bengaluru",
  });
});
test("L08 | a standalone STOP after a partial proposal blocks future turns", async () => {
  const { c, say } = scenario();
  await say("tomorrow");
  await say("STOP");
  const n = c.events.length;
  await say("morning");
  await say("yes");
  assert.equal(c.phase, "stopped");
  assert.equal(c.commands.length, 1);
  assert.equal(c.commands[0].action, "opt-out");
  assert.equal(c.events.length, n);
});
test("R01 | lost receipt survives a reload with one immutable key and one logical write", async () => {
  const { name, id } = await workspace(),
    seen = new Map();
  let fail = true;
  const client = {
    write: async (awb, action, fields, key) => {
      const body = JSON.stringify([awb, action, fields]);
      if (seen.has(key)) assert.equal(seen.get(key), body);
      seen.set(key, body);
      if (fail) throw new TmsError(503);
      return { ok: true };
    },
  };
  await turn(name, id, "customer", "UPI link", undefined, client);
  await turn(name, id, "customer", "yes", "x", client);
  const w = await load(name);
  assert.equal(w.cases[id].phase, "writing");
  assert.equal(overview(w).metrics.rescued, 0);
  fail = false;
  await flush(name, id, client);
  await turn(name, id, "customer", "yes", "x", client);
  assert.equal(seen.size, 1);
  assert.equal(overview(await load(name)).metrics.rescued, 1);
});
test("R02 | STOP takes dispatch priority despite another pending write", async () => {
  const { name, id } = await workspace(),
    calls = [];
  const client = {
    write: async (awb, action) => {
      calls.push(action);
      if (action === "payment-mode") throw new TmsError(503);
      return { ok: true };
    },
  };
  await turn(name, id, "customer", "pay online", undefined, client);
  await turn(name, id, "customer", "yes", undefined, client);
  const result = await turn(name, id, "customer", "STOP", undefined, client);
  assert.equal(result.c.phase, "stopped");
  assert.deepEqual(calls, ["payment-mode", "opt-out"]);
  assert.equal(result.messages.length, 1);
  assert.deepEqual(
    (await turn(name, id, "customer", "hello", undefined, client)).messages,
    [],
  );
});
test("R03 | one exhausted ambiguous command must not permit a new action via Resume AI", async () => {
  const { name, id } = await workspace();
  const client = {
    write: async () => {
      throw new TmsError(503);
    },
  };
  await turn(name, id, "customer", "send UPI link", undefined, client);
  await turn(name, id, "customer", "yes", undefined, client);
  for (let i = 0; i < 3; i++) await flush(name, id, client);
  assert.equal((await load(name)).cases[id].phase, "desk");
  await assert.rejects(
    turn(name, id, "release", "", undefined, client),
    (e) => e.status === 409,
  );
  await assert.rejects(
    turn(name, id, "close", "", undefined, client),
    (e) => e.status === 409,
  );
});
test("O01 | late customer reply after silence appears in the review metric", async () => {
  const { c, say } = scenario();
  silence(c, now + 31 * 60000);
  silence(c, now + 95 * 60000);
  assert.equal(summary(c).metrics.needsReview, 0);
  await say("Please help me", now + 96 * 60000);
  assert.equal(c.phase, "desk");
  assert.equal(summary(c).metrics.needsReview, 1);
});
test("O02 | a later opt-out is visible without erasing the earlier recovery", async () => {
  const { c, say } = scenario();
  await say("pay online");
  await say("yes");
  acknowledge(c, pending(c), now + 1);
  await say("STOP", now + 2);
  acknowledge(c, pending(c), now + 3);
  const d = summary(c);
  assert.equal(d.metrics.rescued, 1);
  assert.equal(d.metrics.resolved, 1);
  assert.equal(d.rows[0].phase, "stopped");
  assert.equal(d.metrics.optedOut, 1);
});
test("O03 | public list preview does not repeat a customer's precise address", async () => {
  const { c, say } = scenario("ADDRESS_ISSUE");
  await say("Flat 8, Lake Road, near City Mall, PIN 560038");
  assert.doesNotMatch(summary(c).rows[0].last, /Lake Road|560038|City Mall/);
});
test("O04 | public projections never include the workspace key or contact digest", () => {
  const { c } = scenario();
  const d = JSON.stringify(
    overview({
      key: "NEVER_EXPOSE_THIS",
      cases: { [c.id]: c },
      blocked: [c.contact],
      cursor: 1,
    }),
  );
  assert.ok(!d.includes("NEVER_EXPOSE_THIS"));
  assert.ok(!d.includes(c.contact));
});
