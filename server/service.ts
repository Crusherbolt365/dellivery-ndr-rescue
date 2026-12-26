import { Tms, TmsError, type Ndr } from "./tms.js";
import { change, digest, read, tenants } from "./store.js";
import {
  acknowledge,
  handoff,
  pending,
  receive,
  record,
  silence,
  start,
  terminal,
  unresolved,
  type Case,
} from "./agent.js";
import { say } from "./language.js";
import { promise, abusive, stop } from "./understand.js";

export class Problem extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg);
  }
}
export type Workspace = {
  key: string;
  cases: Record<string, Case>;
  blocked: string[];
  cursor: number;
  lastPoll?: number;
};
export const pilot = "pilot";
export const evaluation = (key: string) =>
  "eval-" + digest("eval|" + key).slice(0, 32);
function init(key = ""): Workspace {
  return { key, cases: {}, blocked: [], cursor: 1 };
}
export async function load(name: string) {
  const w = (await read<Workspace>(name)).value;
  if (!w) throw new Problem(404, "Workspace not initialized");
  return w;
}
export function find(w: Workspace, id: string) {
  if (!Object.hasOwn(w.cases, id)) throw new Problem(404, "Unknown case");
  return w.cases[id];
}
export async function ingest(
  name: string,
  key: string,
  rows: Ndr[],
  cursor?: number,
) {
  return change(
    name,
    () => init(key),
    (w) => {
      if (w.key !== key) throw new Problem(409, "Workspace key mismatch");
      const byNdr = new Map(Object.values(w.cases).map((c) => [c.ndr, c]));
      const ids: string[] = [];
      for (const row of rows) {
        let c = byNdr.get(row.ndr_id);
        if (!c) {
          c = start(row, name);
          if (w.blocked.includes(c.contact)) {
            c = start(row, name, true);
          }
          if (name !== pilot) c.id = name.slice(5) + "-" + c.id;
          w.cases[c.id] = c;
          byNdr.set(row.ndr_id, c);
        }
        ids.push(c.id);
      }
      if (cursor) {
        w.cursor = cursor;
        w.lastPoll = Date.now();
      }
      return ids;
    },
  );
}
export async function begin(key: string, awb: string) {
  const name = evaluation(key),
    tms = new Tms(key);
  const existing = (await read<Workspace>(name)).value;
  const known = Object.values(existing?.cases || {}).find((c) => c.awb === awb);
  if (known) return known;
  const row = (await tms.page(1, awb)).data.find((n) => n.awb === awb);
  if (!row) throw new Problem(404, "No open NDR for this shipment");
  const [id] = await ingest(name, key, [row]);
  return find(await load(name), id);
}

export async function flush(name: string, id: string, client?: Tms) {
  for (let count = 0; count < 2; count++) {
    const w = await load(name),
      c = find(w, id),
      cmd = pending(c);
    if (!cmd) return c;
    const tms = client ?? new Tms(w.key);
    let status = 0;
    try {
      await tms.write(c.awb, cmd.action, cmd.fields, cmd.id);
    } catch (e) {
      status = e instanceof TmsError ? e.status : 503;
    }
    const updated = await change(name, init, (state) => {
      const current = find(state, id),
        entry = current.commands.find((x) => x.id === cmd.id)!;
      if (entry.done || entry.error) return current;
      entry.attempts++;
      if (!status) acknowledge(current, entry);
      else {
        const permanent = status >= 400 && status < 500 && status !== 429;
        record(
          current,
          "tms",
          "TMS " +
            status +
            (permanent ? " · rejected" : " · acknowledgement pending"),
        );
        if (permanent || entry.attempts >= 4) {
          entry.error = status;
          if (current.phase !== "stopped") {
            handoff(current, "Verify shipment before further changes");
            record(current, "agent", say(current.lang, "desk"));
          }
        } else if (current.phase !== "stopped" && entry.attempts === 1)
          record(current, "agent", say(current.lang, "pending"));
      }
      return current;
    });
    if (status || !pending(updated)) return updated;
  }
  return find(await load(name), id);
}
export type Operation = "customer" | "takeover" | "release" | "ops" | "close";
export async function turn(
  name: string,
  id: string,
  op: Operation,
  text: string,
  turnId?: string,
  client?: Tms,
) {
  const result = await change(name, init, async (w) => {
    const c = find(w, id),
      offset = c.events.length;
    if (turnId && c.turnIds.includes(turnId)) return { c, offset };
    if (turnId) c.turnIds.push(turnId);
    if (op === "customer") {
      await receive(c, text, (p) => (client ?? new Tms(w.key)).pin(p));
      if (c.phase === "stopped" && !w.blocked.includes(c.contact)) {
        w.blocked.push(c.contact);
        for (const peer of Object.values(w.cases))
          if (peer.contact === c.contact && peer.id !== id) {
            peer.phase = "stopped";
            peer.proposal = peer.draft = undefined;
            record(peer, "system", "Contact opted out");
          }
      }
    } else {
      if (terminal(c) || pending(c))
        throw new Problem(409, "This case is locked");
      if (unresolved(c) && (op === "release" || op === "close"))
        throw new Problem(
          409,
          "TMS result uncertain. Check the shipment with dispatch before resuming.",
        );
      if (op === "takeover") {
        if (c.phase === "desk")
          throw new Problem(409, "Already assigned to the desk");
        handoff(c, "Desk took over");
      } else if (c.phase !== "desk")
        throw new Problem(409, "Take over the conversation first");
      else if (op === "release") {
        c.phase = "collecting";
        c.unknown = 0;
        record(c, "system", "Automation resumed");
        record(c, "agent", say(c.lang, "redirect"));
      } else if (op === "close") {
        c.phase = "closed";
        record(c, "system", "Closed by desk");
      } else if (op === "ops") {
        if (
          promise(text) ||
          abusive(text) ||
          stop(text) ||
          /https?:|\d{10}|\bOTP\b/i.test(text)
        )
          throw new Problem(
            422,
            "Remove sensitive details, promises or unsafe language",
          );
        record(c, "ops", text);
      }
    }
    return { c, offset };
  });
  const c = pending(result.c) ? await flush(name, id, client) : result.c;
  return {
    c,
    messages: c.events
      .slice(result.offset)
      .filter((e) => e.kind === "agent")
      .map(({ text }) => ({ text })),
  };
}
export async function sweep(name: string) {
  const retry = await change(name, init, (w) => {
    const ids: string[] = [];
    for (const c of Object.values(w.cases)) {
      silence(c);
      if (pending(c)) ids.push(c.id);
    }
    return ids;
  });
  for (const id of retry.slice(0, 5)) await flush(name, id);
}
export async function poll() {
  const key = process.env.TMS_API_KEY!;
  const tms = new Tms(key);
  const cursor = (await read<Workspace>(pilot)).value?.cursor ?? 1;
  const page = await tms.page(cursor);
  const rows = page.data;
  // Sandbox appends new arrivals. Always inspect the tail in addition to the rolling scan.
  const tail = Math.ceil(page.total / page.per_page);
  if (tail > 0 && tail !== cursor) rows.push(...(await tms.page(tail)).data);
  await ingest(pilot, key, rows, page.next_page || 1);
}
export async function worker() {
  const names = [pilot, ...(await tenants())];
  const outcomes = await Promise.allSettled(names.map(sweep));
  await poll();
  if (outcomes.some((x) => x.status === "rejected"))
    throw new Problem(503, "Incomplete sweep");
}
