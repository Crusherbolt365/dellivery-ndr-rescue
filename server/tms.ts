import { change, digest } from "./store.ts";
import { setTimeout as delay } from "node:timers/promises";
export type Language = "en" | "hi" | "hinglish" | "ta";
export const reasons = [
  "CUSTOMER_NOT_REACHABLE",
  "ADDRESS_ISSUE",
  "COD_NOT_READY",
  "CUSTOMER_REFUSED",
  "FUTURE_DELIVERY_REQUESTED",
  "NOT_ORDERED",
] as const;
export type Reason = (typeof reasons)[number];
export type Ndr = {
  awb: string;
  ndr_id: string;
  brand: string;
  reason_code: Reason;
  attempt_no: number;
  attempted_at: string;
  payment_mode: string;
  cod_amount: number;
  customer: {
    name: string;
    phone: string;
    preferred_language: Language | null;
  };
  address: { city: string; pincode: string; line1: string };
  items: { name: string; qty: number }[];
};
export type Feed = {
  data: Ndr[];
  next_page: number | null;
  total: number;
  per_page: number;
};
export type Payload = Record<string, string>;
export type Action =
  "reattempt" | "address" | "payment-mode" | "rto" | "opt-out";
export class TmsError extends Error {
  constructor(public status: number) {
    super("TMS request failed");
  }
}
export function reservation(log: number[], now: number) {
  while (log.length && now - log[0] >= 60500) log.shift();
  if (log.length >= 30) return log[0] + 60500 - now;
  log.push(now);
  return 0;
}
async function permit(key: string) {
  while (true) {
    const wait = await change(
      "quota-" + digest(key),
      (): number[] => [],
      (log) => reservation(log, Date.now()),
    );
    if (!wait) return;
    await delay(wait + Math.random() * 250);
  }
}
export class Tms {
  constructor(
    private key: string,
    private transport = fetch,
    private throttle = permit,
    private sleep: (n: number) => Promise<void> = delay,
  ) {}
  private async call<T>(path: string, body?: unknown, id?: string): Promise<T> {
    for (let attempt = 0; attempt < 6; attempt++) {
      await this.throttle(this.key);
      let res: Response | undefined;
      try {
        res = await this.transport(
          "https://d2fx6o52qv8n2b.cloudfront.net/v1/" + path,
          {
            method: body ? "POST" : "GET",
            headers: {
              Authorization: "Bearer " + this.key,
              "Content-Type": "application/json",
              ...(id ? { "Idempotency-Key": id } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(10000),
            redirect: "error",
          },
        );
        if (res.ok) return (await res.json()) as T;
        if (res.status < 500 && res.status !== 429 && res.status !== 408)
          throw new TmsError(res.status);
      } catch (e) {
        if (e instanceof TmsError) throw e;
      }
      if (attempt === 5) throw new TmsError(res?.status === 429 ? 429 : 503);
      const hint = res?.headers.get("retry-after");
      const wait = hint
        ? /^\d+$/.test(hint)
          ? Number(hint) * 1000
          : Date.parse(hint) - Date.now()
        : 0;
      await this.sleep(
        Math.max(wait || 0, 250 * 2 ** attempt) + Math.random() * 180,
      );
    }
    throw new TmsError(503);
  }
  page(page = 1, awb?: string) {
    return this.call<Feed>(
      "ndr?status=open&page=" +
        page +
        "&per_page=50" +
        (awb ? "&awb=" + encodeURIComponent(awb) : ""),
    );
  }
  async *pages() {
    let page: number | null = 1;
    while (page) {
      const batch: Feed = await this.page(page);
      yield batch.data;
      page = batch.next_page;
    }
  }
  shipment(awb: string) {
    return this.call<{
      status: string;
      opted_out: boolean;
      timeline: { at: string; event: string }[];
    }>("shipments/" + encodeURIComponent(awb));
  }
  async pin(pin: string) {
    if (!/^[1-9]\d{5}$/.test(pin)) return false;
    const p = await this.call<{ valid: boolean; serviceable: boolean }>(
      "pincodes/" + pin,
    );
    return p.valid && p.serviceable;
  }
  write(awb: string, action: Action, payload: Payload, id: string) {
    return this.call(
      "shipments/" + encodeURIComponent(awb) + "/" + action,
      payload,
      id,
    );
  }
  create(
    reason_code: Reason,
    language: Language,
    customer_name: string,
    id: string,
  ) {
    return this.call<Ndr>(
      "sandbox/ndr",
      { reason_code, language, customer_name },
      id,
    );
  }
}
