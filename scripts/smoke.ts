import assert from "node:assert/strict";
import { Tms } from "../server/tms.ts";
import { allowed, ist } from "../server/understand.ts";
const url = process.argv[2];
if (!url || !/^https:\/\/[\w.-]+$|^http:\/\/127\.0\.0\.1:\d+$/.test(url))
  throw Error("Specify the trusted deployment origin");
const tenant = await fetch(
  "https://d2fx6o52qv8n2b.cloudfront.net/v1/sandbox/tenants",
  {
    method: "POST",
    body: JSON.stringify({ name: "rescue-smoke" }),
    headers: { "Content-Type": "application/json" },
  },
);
const key = (await tenant.json()).api_key;
assert.ok(key);
const tms = new Tms(key, fetch, async () => {});
const rows = (await tms.page()).data;
const offset = allowed(ist(Date.now(), 1), Date.now()) ? 1 : 2;
const tests = [
  [
    "CUSTOMER_NOT_REACHABLE",
    [
      offset === 1 ? "kal shaam ko bhej do" : "parso shaam ko bhej do",
      "Haan sahi hai",
      "yes",
    ],
  ],
  ["COD_NOT_READY", ["பணம் இல்லை. ஆன்லைனில் செலுத்தலாமா?", "ஆம், சரி"]],
  ["CUSTOMER_REFUSED", ["मैंने यह ऑर्डर नहीं किया। रद्द कीजिए।", "हाँ, सही है"]],
  [
    "ADDRESS_ISSUE",
    [
      "My address is Flat 41, Park Road, near City Mall, PIN 56003",
      "Sorry, 560038",
      "Yes",
    ],
  ],
  ["FUTURE_DELIVERY_REQUESTED", ["STOP", "Can you come tomorrow?"]],
] as const;
async function post(path: string, data: object) {
  const r = await fetch(url + "/api/eval/conversations" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  assert.equal(r.status, 200);
  return r.json();
}
for (const [reason, texts] of tests) {
  const row =
    rows.find((r) => r.reason_code === reason) ??
    rows[tests.findIndex((x) => x[0] === reason)];
  const { conversation_id, messages } = await post("", {
    awb: row.awb,
    tms_api_key: key,
  });
  assert.ok(conversation_id && messages[0]?.text);
  for (const text of texts) {
    const reply = await post("/" + conversation_id + "/messages", { text });
    console.log(reason, "replies", reply.messages.length);
    if (text === "Can you come tomorrow?")
      assert.equal(reply.messages.length, 0);
  }
  const shipment: any = await tms.shipment(row.awb);
  console.log(
    reason,
    shipment.status,
    shipment.timeline.map((e: any) => e.event),
  );
  if (reason === "CUSTOMER_NOT_REACHABLE") {
    assert.equal(shipment.next_attempt?.date, ist(Date.now(), offset));
    assert.equal(shipment.next_attempt?.slot, "evening");
    assert.equal(shipment.timeline.length, 2);
  }
  if (reason === "COD_NOT_READY")
    assert.equal(shipment.payment_mode.toLowerCase(), "prepaid_pending");
  if (reason === "ADDRESS_ISSUE")
    assert.ok(shipment.address.line1.startsWith("Flat 41"));
  if (reason === "FUTURE_DELIVERY_REQUESTED") assert.ok(shipment.opted_out);
  if (reason === "CUSTOMER_REFUSED")
    assert.match(shipment.status, /rto|return/i);
}
