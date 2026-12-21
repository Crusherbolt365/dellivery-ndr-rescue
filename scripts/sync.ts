import { Tms } from "../server/tms.ts";
import { ingest, pilot } from "../server/service.ts";
const key = process.env.TMS_API_KEY!;
const rows = [];
for await (const batch of new Tms(key).pages()) rows.push(...batch);
await ingest(pilot, key, rows, 1);
console.log("Synchronized", rows.length, "open NDRs");
