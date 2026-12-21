import type { Workspace } from "./service.ts";
import type { Case } from "./agent.ts";

export const chat = (c: Case) =>
  c.events.filter((e) => ["agent", "customer", "ops"].includes(e.kind));
export const details = (c: Case) => ({
  id: c.id,
  awb: c.awb,
  brand: c.brand,
  customer: c.customer,
  lang: c.lang,
  phase: c.phase,
  reason: c.reason,
  created: c.created,
  updated: c.updated,
  mode: c.commands.some((x) => x.done && x.action === "payment-mode")
    ? "Payment pending"
    : c.mode,
  amount: c.amount,
  city: c.city,
  item: c.item,
  attempt: c.attempt,
  events: c.events,
  action: c.commands.find((k) => k.done)?.action,
  resolved: c.resolved,
});
export function overview(w: Workspace) {
  const priority = (c: Case) =>
    c.phase === "writing" || c.commands.some((k) => k.error)
      ? 3
      : c.events.some((e) => e.kind === "customer") &&
          ["desk", "collecting", "confirming"].includes(c.phase)
        ? 2
        : c.decision === "no_reply"
          ? 0
          : 1;
  const all = Object.values(w.cases).sort(
    (a, b) => priority(b) - priority(a) || b.updated - a.updated,
  );
  const rows = all.map((c) => {
    const messages = chat(c);
    return {
      id: c.id,
      awb: c.awb,
      brand: c.brand,
      customer: c.customer,
      lang: c.lang,
      phase: c.phase,
      reason: c.reason,
      updated: c.updated,
      last: messages.at(-1)?.text.slice(0, 80) || "No outreach",
      action: c.commands.find((k) => k.done)?.action,
    };
  });
  const contacts = all.filter((c) => c.events.some((e) => e.kind === "agent"));
  const contacted = contacts.length;
  const onTime = contacts.filter(
    (c) => c.created - c.events[0].at <= 30 * 60000,
  ).length;
  const replies = contacts.filter((c) =>
    c.events.some((e) => e.kind === "customer"),
  ).length;
  const needsReview = all.filter(
    (c) => c.phase === "desk" && c.decision !== "no_reply",
  ).length;
  const outbound = all.reduce(
    (s, c) =>
      s + c.events.filter((e) => e.kind === "agent" || e.kind === "ops").length,
    0,
  );
  const resolved = all.filter((c) => c.resolved);
  const rescued = resolved.filter((c) =>
    c.commands.some(
      (cmd) =>
        cmd.done &&
        ["reattempt", "address", "payment-mode"].includes(cmd.action),
    ),
  ).length;
  const times = resolved
    .map((c) => c.resolved! - c.created)
    .sort((a, b) => a - b);
  const median = times.length
    ? (times[Math.floor((times.length - 1) / 2)] +
        times[Math.floor(times.length / 2)]) /
      2
    : null;
  const cost = outbound * Number(process.env.MESSAGE_COST_INR || 0.5);
  return {
    revision: Math.max(...all.map((c) => c.updated)),
    rows,
    lastPoll: w.lastPoll,
    metrics: {
      contacted,
      onTime,
      replies,
      needsReview,
      resolved: resolved.length,
      rescued,
      median,
      cost,
      outbound,
      rate: contacted ? (rescued / contacted) * 100 : 0,
    },
    activity: all
      .flatMap((c) =>
        c.events
          .filter((e) => e.kind === "tms" || e.kind === "system")
          .map((e) => ({ ...e, id: c.id, awb: c.awb, brand: c.brand })),
      )
      .sort((a, b) => b.at - a.at)
      .slice(0, 100),
  };
}
export type Summary = ReturnType<typeof overview>;
export type Detail = ReturnType<typeof details>;
