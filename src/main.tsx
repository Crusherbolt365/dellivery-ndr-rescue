import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Inbox,
  ChartNoAxesCombined,
  Activity,
  RefreshCw,
  Plus,
  SlidersHorizontal,
  Search,
  Headset,
  UserRoundCheck,
  MessageCircle,
  ArrowUpRight,
  ArrowLeft,
  Package,
  History,
  CheckCheck,
  Send,
  Languages,
  ChevronRight,
  Check,
  X,
  Info,
  LoaderCircle,
  Truck,
  Copy,
  Sparkles,
  ShieldCheck,
  MessageSquare,
  Clock3,
  BadgeCheck,
  LifeBuoy,
  ChevronDown,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import type { Detail, Summary } from "../server/projection";
import "./style.css";

const reasons = {
  CUSTOMER_NOT_REACHABLE: "Unreachable",
  ADDRESS_ISSUE: "Address issue",
  COD_NOT_READY: "COD not ready",
  CUSTOMER_REFUSED: "Refused",
  FUTURE_DELIVERY_REQUESTED: "Future delivery",
  NOT_ORDERED: "Not ordered",
};
const langs = { en: "English", hi: "Hindi", hinglish: "Hinglish", ta: "Tamil" };
const phases = {
  waiting: "Waiting",
  collecting: "In progress",
  confirming: "Confirming",
  writing: "Syncing",
  resolved: "Resolved",
  desk: "Human desk",
  closed: "Closed",
  stopped: "Opted out",
};
type Row = Summary["rows"][number];
const clock = (n: number) =>
  new Date(n).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
const date = (n: number) =>
  new Date(n).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
const fmt = (n: number) => n.toLocaleString("en-IN");
const age = (n: number) => {
  const min = Math.floor((Date.now() - n) / 60000);
  return min < 1
    ? "Now"
    : min < 60
      ? min + "m"
      : min < 1440
        ? Math.floor(min / 60) + "h"
        : date(n);
};
const active = (p: string) =>
  !["closed", "resolved", "stopped", "writing"].includes(p);
const names = ["Inbox", "Analytics", "Activity"];
const nav = [Inbox, ChartNoAxesCombined, Activity];
async function api(path: string, data?: object) {
  const res = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...data, request_id: crypto.randomUUID() }),
        }
      : {},
  );
  if (!res.headers.get("content-type")?.includes("json"))
    throw Error("Service unavailable. Please retry.");
  const json = await res.json();
  if (!res.ok) throw Error(json.error);
  return json;
}
function Avatar({ name }: { name: string }) {
  return (
    <span className={"avatar a" + ((name.charCodeAt(0) + name.length) % 6)}>
      {name
        .split(" ")
        .slice(0, 2)
        .map((x) => x[0])
        .join("")}
    </span>
  );
}
function Status({ value }: { value: Detail["phase"] }) {
  return <span className={"status " + value}>{phases[value]}</span>;
}
function Metrics({ m }: { m: Summary["metrics"] }) {
  const blocks = [
    [
      "Contacted",
      fmt(m.contacted),
      MessageSquare,
      "Customers sent an opening message",
    ],
    [
      "Resolved",
      fmt(m.resolved),
      BadgeCheck,
      "Acknowledged delivery changes and returns",
    ],
    [
      "Rescue rate",
      +m.rate.toFixed(2) + "% ",
      LifeBuoy,
      "Accepted delivery fixes divided by contacts",
    ],
    [
      "Median resolution",
      m.median === null
        ? "—"
        : m.median < 60000
          ? Math.round(m.median / 1000) + "s"
          : Math.round(m.median / 60000) + " min",
      Clock3,
      "From first contact to TMS receipt",
    ],
  ] as const;
  return (
    <section className="metrics">
      {blocks.map(([title, value, Icon, tip], i) => (
        <article key={title} title={tip}>
          <span className={"tile t" + i}>
            <Icon size={22} />
          </span>
          <div>
            <span>{title}</span>
            <strong>{value}</strong>
          </div>
        </article>
      ))}
    </section>
  );
}
function Queue({
  rows,
  id,
  select,
}: {
  rows: Row[];
  id: string;
  select: (s: string) => void;
}) {
  const [q, query] = useState(""),
    [filter, toggle] = useState(false),
    [state, set] = useState("All"),
    [reason, R] = useState(""),
    [lang, L] = useState(""),
    [brand, B] = useState(""),
    [limit, more] = useState(45);
  const filtered = rows.filter(
    (c) =>
      (state === "All" ||
        (state === "Open"
          ? active(c.phase) && c.phase !== "desk"
          : state === "Desk"
            ? c.phase === "desk"
            : state === "Resolved"
              ? c.phase === "resolved"
              : !active(c.phase) && c.phase !== "resolved")) &&
      (!reason || c.reason === reason) &&
      (!lang || lang === c.lang) &&
      (!brand || brand === c.brand) &&
      [c.awb, c.customer, c.brand]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <aside className="queue">
      <div className="tools">
        <div className="spread">
          <h3>
            Conversations <small>{fmt(filtered.length)}</small>
          </h3>
          <button
            className={
              "icon " + (filter || reason || lang || brand ? "t0" : "")
            }
            aria-label="Filters"
            onClick={() => toggle(!filter)}
          >
            <SlidersHorizontal size={17} />
          </button>
        </div>
        <label className="search">
          <Search size={16} />
          <input
            placeholder="Search name, AWB or brand"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          {q && (
            <button aria-label="Clear search" onClick={() => query("")}>
              <X size={15} />
            </button>
          )}
        </label>
        {filter && (
          <div className="filter">
            {[
              Object.entries(reasons),
              Object.entries(langs),
              [...new Set(rows.map((r) => r.brand))].sort().map((b) => [b, b]),
            ].map((opt, i) => (
              <select
                key={i}
                aria-label={["Reason", "Language", "Brand"][i]}
                value={[reason, lang, brand][i]}
                onChange={(e) => [R, L, B][i](e.target.value)}
              >
                <option value="">
                  All {["reasons", "languages", "brands"][i]}
                </option>
                {opt.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            ))}
            <button
              onClick={() => {
                R("");
                L("");
                B("");
                set("All");
                query("");
              }}
            >
              Reset filters
            </button>
          </div>
        )}
        <div className="tabs">
          {["All", "Open", "Desk", "Resolved", "Other"].map((s) => (
            <button key={s} aria-pressed={state === s} onClick={() => set(s)}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="rows" key={q + state + reason + brand + lang}>
        {filtered.slice(0, limit).map((r) => (
          <button
            key={r.id}
            className={"row " + (r.id === id ? "selected" : "")}
            onClick={() => select(r.id)}
          >
            <Avatar name={r.customer} />
            <div>
              <div className="spread">
                <b>{r.customer}</b>
                <time>{age(r.updated)}</time>
              </div>
              <p title={r.last}>
                {r.brand} · …{r.awb.slice(-5)} · {r.last}
              </p>
              <div className="tags">
                <Status value={r.phase} />
                <span>{reasons[r.reason] || r.reason}</span>
              </div>
            </div>
          </button>
        ))}
        {!filtered.length && (
          <p className="empty">No conversations match these filters.</p>
        )}
        {filtered.length > limit && (
          <button className="more" onClick={() => more(limit + 60)}>
            Load more <ChevronDown size={15} />
          </button>
        )}
      </div>
    </aside>
  );
}
function Shipment({ c, back }: { c: Detail; back: () => void }) {
  const [copied, set] = useState(false);
  return (
    <aside className="shipment">
      <div className="facts">
        <h3>
          <button
            className="icon compact"
            aria-label="Back to conversation"
            onClick={back}
          >
            <ArrowLeft />
          </button>
          <Package size={18} />
          Shipment details
        </h3>
        <div className="awb">
          {c.awb}
          <button
            aria-label="Copy AWB"
            onClick={() =>
              navigator.clipboard.writeText(c.awb).then(() => {
                set(true);
                setTimeout(() => set(false), 1800);
              })
            }
          >
            {copied ? <Check size={15} /> : <Copy size={14} />}
          </button>
        </div>
        {Object.entries({
          Brand: c.brand,
          Destination: c.city,
          Payment: c.mode + " · ₹" + fmt(c.amount),
          Attempt: "#" + c.attempt,
          Reason: reasons[c.reason] || c.reason,
        }).map(([k, v]) => (
          <div className="spread fact" key={k}>
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="timeline">
        {c.action && (
          <div className="receipt">
            <BadgeCheck size={17} />
            {
              {
                reattempt: "Re-attempt scheduled",
                address: "Address updated",
                "payment-mode": "Payment link sent",
                rto: "Return confirmed",
                "opt-out": "Contact opted out",
              }[c.action]
            }
          </div>
        )}
        <h3>
          <History size={18} />
          Timeline
        </h3>
        {[...c.events].reverse().map((e, i) => (
          <div className={"event " + e.kind} key={i}>
            <span />
            <div>
              <b>
                {
                  {
                    agent: "Agent replied",
                    customer: "Customer replied",
                    ops: "Desk replied",
                    system: e.text,
                    tms: e.text,
                  }[e.kind]
                }
              </b>
              <time>
                {date(e.at)} · {clock(e.at)}
              </time>
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}
type Run = (op: string, text?: string) => Promise<boolean>;
function Thread({
  c,
  customer = false,
  busy,
  run,
  back,
  info,
  open,
}: {
  c: Detail;
  customer?: boolean;
  busy: boolean;
  run: Run;
  back: () => void;
  info?: () => void;
  open?: () => void;
}) {
  const [text, input] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [c.id, c.events.length, customer]);
  const manual = c.phase === "desk",
    can = active(c.phase);
  const messages = c.events.filter((e) =>
    ["agent", "ops", "customer"].includes(e.kind),
  );
  const submit = async (t: string) => {
    if (
      t.trim() &&
      !busy &&
      (await run(customer ? "customer" : "ops", t.trim()))
    )
      input("");
  };
  return (
    <section className={customer ? "phone" : "thread"}>
      {customer ? (
        <div className="phoneHead">
          <button aria-label="Back to desk" onClick={back}>
            <ArrowLeft />
          </button>
          <img src="/mark.svg" width="38" alt="" />
          <div>
            <b>
              Dellivery <BadgeCheck size={15} />
            </b>
            <span>Sandbox · {c.awb}</span>
          </div>
        </div>
      ) : (
        <div className="threadHead">
          <button
            aria-label="Back to inbox"
            className="mobile icon"
            onClick={back}
          >
            <ArrowLeft />
          </button>
          <Avatar name={c.customer} />
          <div className="identity">
            <b>{c.customer}</b>
            <span>
              <Languages size={14} />
              {langs[c.lang]}
              <i /> {c.brand}
            </span>
          </div>
          <button
            className="icon compact"
            aria-label="Shipment details"
            onClick={info}
          >
            <Info size={19} />
          </button>
          {can ? (
            <button
              className="btn"
              disabled={busy || c.reviewRequired}
              onClick={() => run(manual ? "release" : "takeover")}
            >
              <Headset size={16} />
              {manual ? "Resume AI" : "Take over"}
            </button>
          ) : (
            <Status value={c.phase} />
          )}
        </div>
      )}
      {!customer && c.reviewRequired && (
        <p className="notice" role="status">
          TMS result uncertain. Verify the shipment with dispatch before any new
          action.
        </p>
      )}
      <div className="messages" ref={ref} aria-live="polite">
        {customer && (
          <p className="notice">
            Customer simulator · Use fictional details only
          </p>
        )}
        {messages.map((e, i) => {
          const own = customer ? e.kind === "customer" : e.kind !== "customer";
          return (
            <React.Fragment key={i}>
              {(!i || date(messages[i - 1].at) !== date(e.at)) && (
                <div className="day">
                  {date(e.at) === date(Date.now()) ? "Today" : date(e.at)}
                </div>
              )}
              <div className={"msg " + (own ? "own" : "")}>
                {!customer && (
                  <div className="speaker">
                    {e.kind === "agent" ? (
                      <>
                        <Sparkles size={13} />
                        Rescue AI
                      </>
                    ) : e.kind === "ops" ? (
                      <>
                        <Headset size={13} />
                        Ops desk
                      </>
                    ) : (
                      c.customer.split(" ")[0]
                    )}
                  </div>
                )}
                <div className="bubble">
                  {e.text}
                  <time>
                    {clock(e.at)}
                    {own && <CheckCheck size={14} />}
                  </time>
                </div>
              </div>
            </React.Fragment>
          );
        })}
        {busy && <div className="day">Working…</div>}
      </div>
      {can && (manual || customer) ? (
        <div className="compose">
          {customer && c.phase === "confirming" && (
            <div className="quick">
              {{
                en: ["Yes", "No"],
                hi: ["हाँ", "नहीं"],
                ta: ["ஆம்", "இல்லை"],
                hinglish: ["Haan", "Nahi"],
              }[c.lang].map((a) => (
                <button key={a} disabled={busy} onClick={() => submit(a)}>
                  {a}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(text);
            }}
          >
            <input
              aria-label="Message"
              value={text}
              maxLength={1000}
              placeholder={customer ? "Message" : "Reply as ops…"}
              onChange={(e) => input(e.target.value)}
            />
            <button aria-label="Send" disabled={busy || !text.trim()}>
              <Send size={18} />
            </button>
          </form>
        </div>
      ) : customer ? (
        <div className="foot">{phases[c.phase]}</div>
      ) : null}
      {!customer && (
        <div className="foot">
          <span>
            {manual ? <UserRoundCheck size={15} /> : <Sparkles size={15} />}
            {manual ? "Desk active" : can ? "AI agent active" : phases[c.phase]}
          </span>
          {manual && (
            <button
              disabled={busy || c.reviewRequired}
              onClick={() => run("close")}
            >
              Close case
            </button>
          )}
          <button className="channel" onClick={open}>
            <MessageCircle size={16} />
            Customer chat
            <ArrowUpRight size={14} />
          </button>
        </div>
      )}
    </section>
  );
}
function Analytics({ data }: { data: Summary }) {
  const m = data.metrics;
  return (
    <div className="analytics">
      <section>
        <h3>Failure reasons</h3>
        {Object.entries(reasons).map(([k, v]) => {
          const n = data.rows.filter((r) => r.reason === k).length;
          return n ? (
            <div className="stat" key={k}>
              <div className="spread">
                {v}
                <b>{fmt(n)}</b>
              </div>
              <progress value={n} max={data.rows.length} />
            </div>
          ) : null;
        })}
      </section>
      <section>
        <h3>Recovery outcomes</h3>
        {Object.entries({
          reattempt: "Re-attempt scheduled",
          address: "Address corrected",
          "payment-mode": "Prepaid link sent",
          rto: "Returned to seller",
          "opt-out": "Opt-out receipts",
        }).map(([k, v]) => (
          <div className="stat spread" key={k}>
            {v}
            <b>
              {fmt(
                k === "opt-out"
                  ? m.optedOut
                  : data.rows.filter((r) => r.action === k).length,
              )}
            </b>
          </div>
        ))}
        <p>
          Rescue rate counts TMS-accepted fixes per customer contacted. Delivery
          scans are still needed to verify recovery.
        </p>
      </section>
      <section>
        <h3>Outreach &amp; handoff</h3>
        <div className="spread stat">
          Contacted within 30 min<b>{fmt(m.onTime)}</b>
        </div>
        <div className="spread stat">
          Customer replies<b>{fmt(m.replies)}</b>
        </div>
        <div className="spread stat">
          Desk cases excluding silence<b>{fmt(m.needsReview)}</b>
        </div>
        <div className="spread stat">
          Uncertain TMS outcomes<b>{fmt(m.unresolved)}</b>
        </div>
        <p>
          Contact time starts at the failed attempt. The initial import includes
          historical failures.
        </p>
      </section>
      <section>
        <h3>Estimated cost per rescue</h3>
        <h1>{m.rescued ? "₹" + (m.cost / m.rescued).toFixed(2) : "—"}</h1>
        <p>
          {fmt(m.outbound)} outbound messages × ₹
          {m.outbound ? (m.cost / m.outbound).toFixed(2) : 0} assumed per
          message, divided by {m.rescued} accepted fixes.
        </p>
        <p>
          Excludes staff and hosting costs. This pilot includes simulated
          customer replies and unanswered seed cases.
        </p>
      </section>
    </div>
  );
}
function App() {
  const [page, tab] = useState(0),
    [data, set] = useState<Summary>(),
    [id, select] = useState(""),
    [detail, show] = useState<Detail>(),
    [busy, spin] = useState(false),
    [error, fail] = useState(""),
    [modal, open] = useState(false),
    [view, mode] = useState("list"),
    [version, refresh] = useState(0);
  const revision = useRef(0);
  const [reason, R] = useState("CUSTOMER_NOT_REACHABLE"),
    [lang, L] = useState("en");
  const c = detail?.id === id ? detail : undefined;
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        if (view !== "chat") {
          const d = (await api("desk?since=" + revision.current)) as Summary & {
            unchanged?: boolean;
          };
          if (live && !d.unchanged) {
            revision.current = d.revision;
            set(d);
            if (!id && d.rows.length)
              select(
                d.rows.find((r) => r.phase === "confirming")?.id ||
                  d.rows[0].id,
              );
          }
        }
        if (id) {
          const next = await api("cases/" + id);
          if (live)
            show((old) =>
              old?.id === next.id && old!.updated > next.updated ? old : next,
            );
        }
      } catch (e: any) {
        if (live) fail(e.message);
      }
    }
    load();
    const t = setInterval(
      () => {
        if (!document.hidden) load();
      },
      view === "chat" || c?.phase === "desk" ? 6000 : 18000,
    );
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [id, version, view, c?.phase === "desk"]);
  const choose = (id: string) => {
    select(id);
    mode("thread");
    tab(0);
  };
  const run: Run = async (op, text) => {
    if (busy) return false;
    spin(true);
    fail("");
    try {
      if (op === "new") {
        const result = await api("cases", { lang, reason });
        choose(result.id);
        open(false);
        mode("chat");
      } else if (op === "sync") await api("sync", {});
      else show(await api("cases/" + id, { op, text }));
      if (op === "sync") revision.current = 0;
      refresh((x) => x + 1);
      return true;
    } catch (e: any) {
      fail(e.message);
      return false;
    } finally {
      spin(false);
    }
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        open(false);
        if (view === "chat") mode("thread");
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [view]);
  return (
    <>
      <header>
        <div className="bar">
          <div className="logo">
            <img src="/mark.svg" width="33" alt="" />
            Dellivery <span>Rescue</span>
          </div>
          <nav>
            {names.map((n, i) => {
              const Icon = nav[i];
              return (
                <button
                  key={n}
                  aria-pressed={page === i}
                  onClick={() => {
                    tab(i);
                    mode("list");
                  }}
                >
                  <Icon size={17} />
                  {n}
                </button>
              );
            })}
          </nav>
          <div className="account">
            <span className="live">Sandbox</span>
            <span className="user" title="Operations desk">
              OP
            </span>
          </div>
        </div>
      </header>
      <main>
        <div className="title spread">
          <h1>{["Rescue inbox", "Analytics", "Activity log"][page]}</h1>
          <div>
            <button
              className="btn"
              disabled={busy}
              onClick={() => run("sync")}
              title={
                data?.lastPoll
                  ? "Last TMS poll " +
                    date(data.lastPoll) +
                    " " +
                    clock(data.lastPoll)
                  : "Poll TMS"
              }
            >
              <RefreshCw className={busy ? "spin" : ""} size={15} />
              Sync TMS
            </button>
            <button className="btn primary" onClick={() => open(true)}>
              <Plus size={17} />
              New case
            </button>
          </div>
        </div>
        {data ? (
          <>
            {page !== 2 && <Metrics m={data.metrics} />}
            {page === 0 ? (
              <div className={"panel " + view}>
                <Queue rows={data.rows} id={id} select={choose} />
                {c ? (
                  <>
                    <Thread
                      key={id}
                      c={c}
                      busy={busy}
                      run={run}
                      back={() => mode("list")}
                      info={() => mode("info")}
                      open={() => mode("chat")}
                    />
                    <Shipment c={c} back={() => mode("thread")} />
                  </>
                ) : (
                  <div className="loading">
                    {id ? (
                      <LoaderCircle className="spin" />
                    ) : (
                      "Create a case to start"
                    )}
                  </div>
                )}
              </div>
            ) : page === 1 ? (
              <Analytics data={data} />
            ) : (
              <div className="feed">
                {data.activity.map((a, i) => (
                  <button key={i} onClick={() => choose(a.id)}>
                    {a.kind === "tms" ? <Truck /> : <ShieldCheck />}
                    <div>
                      <b>{a.text}</b>
                      <span>
                        {a.awb} · {a.brand}
                      </span>
                    </div>
                    <time>
                      {date(a.at)} · {clock(a.at)}
                    </time>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="loading">
            <LoaderCircle className="spin" />
            Loading cases…
          </div>
        )}
      </main>
      {modal && (
        <div className="overlay">
          <form
            className="dialog"
            role="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              run("new");
            }}
          >
            <div className="spread">
              <h2>New sandbox case</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => open(false)}
              >
                <X />
              </button>
            </div>
            <p>
              Create an NDR in the TMS and open the customer chat. Use fictional
              details only.
            </p>
            <label>
              Failure reason
              <select value={reason} onChange={(e) => R(e.target.value)}>
                {Object.entries(reasons)
                  .slice(0, 5)
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Customer language
              <select value={lang} onChange={(e) => L(e.target.value)}>
                {Object.entries(langs).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn primary" disabled={busy}>
              {busy ? "Creating…" : "Start conversation"}
              <ArrowUpRight size={16} />
            </button>
          </form>
        </div>
      )}
      {view === "chat" && (
        <div className="overlay" role="dialog" aria-label="Customer simulator">
          {c ? (
            <Thread
              key={"chat" + id}
              customer
              c={c}
              busy={busy}
              run={run}
              back={() => mode("thread")}
            />
          ) : (
            <LoaderCircle className="spin" />
          )}
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
          <button
            onClick={() => {
              refresh((x) => x + 1);
              fail("");
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
