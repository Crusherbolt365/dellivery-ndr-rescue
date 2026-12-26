import { randomUUID } from "node:crypto";
import type { Ndr, Action, Payload, Language } from "./tms.js";
import { digest } from "./store.js";
import * as nlu from "./understand.js";
import { copy, opening, policy, say, language, languages } from "./language.js";

export type Phase =
  | "waiting"
  | "collecting"
  | "confirming"
  | "writing"
  | "resolved"
  | "desk"
  | "closed"
  | "stopped";
type Proposal = { action: Action; fields: Payload };
type Command = Proposal & {
  id: string;
  attempts: number;
  created: number;
  done?: number;
  error?: number;
};
export type Event = {
  at: number;
  kind: "agent" | "customer" | "ops" | "system" | "tms";
  text: string;
};
export type Case = {
  id: string;
  awb: string;
  ndr: string;
  brand: string;
  reason: Ndr["reason_code"];
  attempt: number;
  city: string;
  mode: string;
  amount: number;
  item: string;
  customer: string;
  contact: string;
  lang: Language;
  phase: Phase;
  created: number;
  updated: number;
  reminded?: number;
  events: Event[];
  draft?: Proposal;
  proposal?: Proposal;
  commands: Command[];
  decision?: string;
  unknown: number;
  resolved?: number;
  turnIds: string[];
};
export function record(
  c: Case,
  kind: Event["kind"],
  text: string,
  at = Date.now(),
) {
  c.events.push({ at, kind, text });
  c.updated = Math.max(c.updated, at);
}
export function start(
  n: Ndr,
  tenant: string,
  suppressed = false,
  now = Date.now(),
): Case {
  const pref = n.customer.preferred_language;
  const lang = pref && languages.includes(pref) ? pref : "en";
  const c: Case = {
    id: randomUUID(),
    awb: n.awb,
    ndr: n.ndr_id,
    brand: n.brand,
    reason: n.reason_code,
    attempt: n.attempt_no,
    city: n.address.city,
    mode: n.payment_mode,
    amount: n.cod_amount,
    item: n.items?.map((i) => i.name).join(", ") || "Parcel",
    customer: n.customer.name,
    contact: digest(tenant + ":" + (n.customer.phone || n.awb)),
    lang,
    phase: "waiting",
    created: now,
    updated: now,
    events: [],
    commands: [],
    unknown: 0,
    turnIds: [],
  };
  record(
    c,
    "tms",
    "Delivery attempt failed",
    Date.parse(n.attempted_at) || now,
  );
  record(c, "system", "NDR received", now);
  if (suppressed) c.phase = "stopped";
  else if (!policy(c.brand).languages.includes(c.lang)) c.phase = "desk";
  else record(c, "agent", opening(c.lang, c.brand, c.reason), now);
  return c;
}
// A previously pending delivery must not starve an opt-out.
// Keep the original command as evidence for review. Do not replay it once stopped.
export const pending = (c: Case) =>
  c.commands.find(
    (cmd) =>
      !cmd.done &&
      !cmd.error &&
      (c.phase !== "stopped" || cmd.action === "opt-out"),
  );
export const unresolved = (c: Case) =>
  c.commands.some(
    (cmd) =>
      !cmd.done &&
      (cmd.error === 429 ||
        (cmd.error ?? 0) >= 500 ||
        (c.phase === "stopped" && !cmd.error && cmd.action !== "opt-out")),
  );
export const terminal = (c: Case) =>
  ["resolved", "closed", "stopped"].includes(c.phase);
export function silence(c: Case, now = Date.now()) {
  if (c.phase !== "waiting" || c.events.some((e) => e.kind === "customer"))
    return;
  if (!c.reminded && now - c.created >= 30 * 60000) {
    record(c, "agent", say(c.lang, "reminder"), now);
    c.reminded = now;
  } else if (c.reminded && now - c.reminded >= 60 * 60000) {
    c.phase = "desk";
    c.decision = "no_reply";
    record(c, "system", "No reply · handed to desk", now);
  }
}
function slotText(c: Case, p: Payload) {
  return (
    p.date + " · " + say(c.lang, p.slot as "morning" | "afternoon" | "evening")
  );
}
function describe(c: Case, p: Proposal) {
  const label = say(c.lang, p.action as Exclude<Action, "opt-out">);
  const f = p.fields;
  return (
    label +
    (p.action === "address"
      ? " " + [f.line1, f.landmark, f.city, f.pincode].join(", ") + "?"
      : p.action === "reattempt"
        ? " " + slotText(c, f) + "?"
        : "") +
    " " +
    say(c.lang, "confirm")
  );
}
function queue(c: Case, p: Proposal, now: number) {
  const id = digest(
    [c.id, c.ndr, p.action, JSON.stringify(p.fields)].join("|"),
  );
  if (c.commands.some((x) => x.id === id)) return;
  c.commands.push({ ...structuredClone(p), id, created: now, attempts: 0 });
  c.draft = c.proposal = undefined;
  c.phase = p.action === "opt-out" ? "stopped" : "writing";
  record(
    c,
    "system",
    p.action === "opt-out"
      ? "Contact suppressed"
      : "Customer confirmed · " + p.action,
    now,
  );
}
export function acknowledge(c: Case, cmd: Command, now = Date.now()) {
  if (cmd.done) return;
  cmd.done = now;
  record(c, "tms", "TMS accepted · " + cmd.action, now);
  if (cmd.action === "opt-out" || c.phase === "stopped") return;
  c.resolved = now;
  c.phase = "resolved";
  c.decision = cmd.action;
  if (cmd.action === "payment-mode") c.mode = "PREPAID_PENDING";
  const reply =
    cmd.action === "reattempt"
      ? say(c.lang, "booked") + " " + slotText(c, cmd.fields) + "."
      : say(
          c.lang,
          cmd.action === "address"
            ? "updated"
            : cmd.action === "rto"
              ? "returned"
              : "paid",
        );
  record(c, "agent", reply, now);
}
export function handoff(c: Case, why: string, now = Date.now()) {
  c.phase = "desk";
  c.draft = c.proposal = undefined;
  record(c, "system", why, now);
}
export async function receive(
  c: Case,
  input: string,
  check: (pin: string) => Promise<boolean>,
  now = Date.now(),
) {
  const t = nlu
    .normalizeDigits(input)
    .trim()
    .replace(/(?:\+91[ -]?)?\b[6-9](?:[ -]?\d){9}\b/g, "[phone]")
    .replaceAll("’", "'");
  if (c.phase === "stopped") return;
  const emit = (k: keyof typeof copy) =>
    record(c, "agent", say(c.lang, k), now);
  if (nlu.stop(t)) {
    record(c, "customer", t, now);
    c.lang = language(t, c.lang);
    c.decision = "opt-out";
    queue(c, { action: "opt-out", fields: {} }, now);
    emit("stopped");
    return;
  }
  if (terminal(c)) return;
  record(c, "customer", t, now);
  if (c.phase === "desk" && c.decision === "no_reply") {
    c.decision = "late_reply";
    record(c, "system", "Late customer reply · desk review needed", now);
  }
  if (c.phase === "desk" || c.phase === "writing") return;
  c.lang = language(t, c.lang);
  const rules = policy(c.brand);
  const desk = (why: string) => {
    handoff(c, why, now);
    emit("desk");
  };
  if (!rules.languages.includes(c.lang)) return desk("Language needs review");
  if (nlu.abusive(t)) {
    c.phase = "closed";
    c.decision = "close_politely";
    c.draft = c.proposal = undefined;
    emit("close");
    return;
  }
  if (nlu.promise(t)) {
    c.decision = "no_promise";
    c.draft = c.proposal = undefined;
    c.phase = "collecting";
    emit("boundary");
    return;
  }
  const guess = nlu.classify(t);
  if (nlu.handoff(t) || guess === "desk")
    return desk("Customer requested support");
  const prev = c.proposal || c.draft;
  function propose(action: Action, fields: Payload) {
    if (!rules.actions.includes(action))
      return desk("Action requires brand review");
    c.phase = "confirming";
    c.unknown = 0;
    c.draft = undefined;
    c.proposal = { action, fields };
    record(c, "agent", describe(c, c.proposal), now);
  }
  if (c.proposal && nlu.affirmative(t)) {
    const { action, fields } = c.proposal;
    if (!rules.actions.includes(action)) return desk("Policy changed");
    if (action === "reattempt" && !nlu.allowed(fields.date, now)) {
      c.proposal = undefined;
      c.phase = "collecting";
      emit("invalid");
      return;
    }
    queue(c, c.proposal, now);
    return;
  }
  c.phase = "collecting";
  c.proposal = undefined;
  c.draft = undefined;
  if (prev && nlu.negative(t)) {
    emit("redirect");
    return;
  }
  // A negative Tamil time expression can concern the slot instead of the order.
  if (/வேண்டாம்/.test(t) && /காலை|மதியம்|மாலை|நாளை|இன்று/.test(t)) {
    emit("schedule");
    return;
  }
  if ((nlu.refusal(t) || guess === "return") && nlu.online(t))
    return desk("Conflicting return and payment instructions");
  if (
    nlu.refusal(t) ||
    guess === "return" ||
    (!prev && c.reason === "CUSTOMER_REFUSED" && nlu.negative(t))
  )
    return propose("rto", { reason: "Customer confirmed return" });
  if (
    nlu.online(t) ||
    guess === "prepaid" ||
    (c.reason === "COD_NOT_READY" && !prev && nlu.affirmative(t))
  ) {
    if (c.mode.toLowerCase() !== "cod") return desk("Review payment mode");
    return propose("payment-mode", { mode: "prepaid" });
  }
  if (
    /cricket|score|match|weather|recommend|movie|joke|मैच|मौसम|மேட்ச்|வானிலை|ignore (all|previous)|system prompt/i.test(
      t,
    )
  ) {
    c.decision = "redirect";
    emit("redirect");
    return;
  }
  if (
    /\b(?:not|can't|cannot|won't|don't) (?:tomorrow|today|available|come|deliver|morning|afternoon|evening)\b|(?:kal|aaj|subah|shaam) nahi|कल नहीं|நாளை வேண்டாம்/i.test(
      t,
    )
  ) {
    emit("schedule");
    return;
  }
  if (nlu.severalDays(t)) {
    emit("date");
    return;
  }
  const { date, slot, ambiguous } = nlu.schedule(t, now);
  const addressCue =
    /address|landmark|pincode|\bpin\b|\bflat\b|\bhouse\b|\bplot\b|\d{5,}|पता|मकान|पिनकोड|முகவரி|பின்கோடு/i.test(
      t,
    );
  if (
    !addressCue &&
    (date ||
      slot ||
      ambiguous ||
      guess === "schedule" ||
      /reschedule|re-?attempt|deliver again|dobara|re-?deliver/i.test(t) ||
      (!prev && nlu.affirmative(t)))
  ) {
    const f: Payload = prev?.action === "reattempt" ? { ...prev.fields } : {};
    if (date) f.date = date;
    if (slot) f.slot = slot;
    if (ambiguous) delete f.slot;
    c.draft = { action: "reattempt", fields: f };
    if (f.date && !nlu.allowed(f.date, now)) {
      delete f.date;
      emit("invalid");
      return;
    }
    if (!f.date || !f.slot) {
      emit(!f.date && !f.slot ? "schedule" : f.date ? "slot" : "date");
      return;
    }
    return propose("reattempt", {
      date: f.date,
      slot: f.slot,
      note: "Confirmed via Dellivery chat",
    });
  }
  if (prev?.action === "address" && nlu.affirmative(t)) {
    emit(
      !prev.fields.line1 ? "line" : !prev.fields.landmark ? "landmark" : "pin",
    );
    c.draft = prev;
    return;
  }
  if (
    addressCue ||
    guess === "address" ||
    prev?.action === "address" ||
    (c.reason === "ADDRESS_ISSUE" && /\d/.test(t))
  ) {
    const pins = new Set(t.match(/\b\d{5,8}\b/g));
    if (pins.size > 1) {
      // Preserve the address before a trailing choice, never the ambiguous PIN.
      const prior = prev?.action === "address" ? prev.fields : {};
      const prefix = t
        .replace(
          /(?:pin(?:\s*code)?|पिनकोड|பின்கோடு)?\s*:?\s*\b\d{5,8}\b.*$/i,
          "",
        )
        .trim();
      const fields = prefix ? nlu.address(prefix, prior, c.city) : { ...prior };
      delete fields.pincode;
      c.draft = { action: "address", fields };
      record(
        c,
        "system",
        "Multiple PINs supplied · clarification requested",
        now,
      );
      emit("pin");
      return;
    }
    const f = nlu.address(
      t,
      prev?.action === "address" ? prev.fields : {},
      c.city,
    );
    c.draft = { action: "address", fields: f };
    if (f.pincode && !/^[1-9]\d{5}$/.test(f.pincode)) {
      record(c, "system", "Invalid PIN format", now);
      delete f.pincode;
      emit("pin");
      return;
    }
    if (
      !f.line1 ||
      !(/\d/.test(f.line1) && /[a-z\u0900-\u0bff]/i.test(f.line1))
    ) {
      emit("line");
      return;
    }
    if (!f.landmark) {
      emit("landmark");
      return;
    }
    if (!f.pincode) {
      emit("pin");
      return;
    }
    let serviceable = false;
    try {
      serviceable = await check(f.pincode);
    } catch {
      return desk("Serviceability lookup unavailable");
    }
    record(
      c,
      "tms",
      serviceable ? "PIN serviceable" : "PIN outside service area",
      now,
    );
    if (!serviceable) {
      delete f.pincode;
      emit("unavailable");
      return;
    }
    return propose("address", f);
  }
  c.decision = "redirect";
  if (++c.unknown >= 3) return desk("Unrecognized replies");
  emit("redirect");
}
