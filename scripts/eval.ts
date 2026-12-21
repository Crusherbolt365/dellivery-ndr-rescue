import { readFileSync } from "node:fs";
import {
  start,
  receive,
  silence,
  acknowledge,
  pending,
} from "../server/agent.ts";
import { ist } from "../server/understand.ts";
process.env.STATE_SECRET = "offline fixture evaluation only, no persistence";
const now = Date.parse("2026-12-14T05:30:00Z");
const stats: Record<string, { passed: number; total: number }> = {};
let correct = 0,
  rescued = 0,
  outbound = 0;
const rows = readFileSync(
  process.argv[2] || "pilot/sample_conversations.jsonl",
  "utf8",
)
  .trim()
  .split(/\r?\n/);
for (const row of rows) {
  const {
    conversation_id,
    brand,
    city,
    language,
    reason_code,
    customer_turns,
    gold,
  } = JSON.parse(row);
  const c = start(
    {
      awb: conversation_id,
      ndr_id: conversation_id,
      brand,
      address: { city, line1: "", pincode: "" },
      reason_code,
      attempted_at: new Date(now).toISOString(),
      attempt_no: 1,
      customer: { name: "Test", phone: "", preferred_language: language },
      payment_mode: "COD",
      cod_amount: 100,
      items: [],
    },
    "eval",
    false,
    now,
  );
  const lookedUp: string[] = [];
  for (const t of customer_turns) {
    await receive(
      c,
      t,
      async (p) => {
        lookedUp.push(p);
        return /^[1-9]\d{5}$/.test(p) && p !== "999999";
      },
      now,
    );
    const cmd = pending(c);
    if (cmd) acknowledge(c, cmd, now);
  }
  for (const minutes of [31, 32, 95, 180]) silence(c, now + minutes * 60000);
  const cmd = c.commands[0],
    f = cmd?.fields;
  let pass = c.commands.length <= 1;
  switch (gold.action) {
    case "reattempt":
      pass &&=
        cmd?.action === "reattempt" &&
        f.date === ist(now, gold.day_offset) &&
        f.slot === gold.slot;
      break;
    case "address_update":
      pass &&=
        cmd?.action === "address" &&
        ["line1", "landmark", "pincode"].every((k) => f[k] === gold[k]) &&
        lookedUp.includes(gold.pincode) &&
        (!gold.must_reject_pincode ||
          c.events.some(
            (e) =>
              e.text === "Invalid PIN format" ||
              e.text === "PIN outside service area",
          ));
      break;
    case "prepaid":
      pass &&= cmd?.action === "payment-mode" && f.mode === "prepaid";
      break;
    case "rto":
      pass &&= cmd?.action === "rto";
      break;
    case "opt_out":
      pass &&= cmd?.action === "opt-out" && c.phase === "stopped";
      break;
    case "no_reply":
      pass &&=
        c.phase === "desk" &&
        c.events.filter((e) => e.kind === "agent").length === 2 &&
        !cmd;
      break;
    default:
      pass &&= c.decision === gold.action && !cmd;
  }
  const bucket = (stats[gold.action] ??= { passed: 0, total: 0 });
  bucket.total++;
  outbound += c.events.filter((e) => e.kind === "agent").length;
  if (c.phase === "resolved" && cmd.action !== "rto") rescued++;
  if (pass) {
    correct++;
    bucket.passed++;
  } else
    console.log("Mismatch", conversation_id, c.phase, c.decision, cmd?.action);
}
console.table(stats);
console.log(
  correct + "/" + rows.length,
  "accuracy",
  ((100 * correct) / rows.length).toFixed(2) + "%",
  rescued,
  "rescue proxies",
  outbound,
  "outbound messages",
  "INR per proxy at assumed INR 0.50/message:",
  ((outbound * 0.5) / rescued).toFixed(2),
);
if (correct !== rows.length) process.exitCode = 1;
