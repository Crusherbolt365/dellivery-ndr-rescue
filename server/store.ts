import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { get, put, list, BlobPreconditionFailedError } from "@vercel/blob";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

function secret() {
  const s = process.env.STATE_SECRET;
  if (!s || s.length < 32) throw Error("STATE_SECRET is required");
  return s;
}
export const digest = (value: string) =>
  createHmac("sha256", secret()).update(value).digest("hex");
const encryptionKey = () => Buffer.from(digest("case-encryption-v1"), "hex");
function seal(data: unknown) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const body = Buffer.concat([
    cipher.update(gzipSync(JSON.stringify(data), { level: 2 })),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
function open(data: Buffer) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    data.subarray(0, 12),
  );
  decipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(
    gunzipSync(
      Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]),
    ).toString(),
  );
}
const remote = () => !!process.env.BLOB_READ_WRITE_TOKEN;
function path(name: string) {
  if (!/^[a-z0-9-]+$/.test(name)) throw Error("Bad store name");
  return name + ".bin";
}
export async function read<T>(
  name: string,
): Promise<{ value?: T; etag?: string }> {
  const key = path(name);
  if (remote()) {
    const r = await get(key, { access: "private", useCache: false });
    if (r?.statusCode !== 200) return {};
    return {
      value: open(Buffer.from(await new Response(r.stream).arrayBuffer())),
      etag: r.blob.etag.replace(/^W\//, ""),
    };
  }
  if (process.env.VERCEL) throw Error("No durable store");
  try {
    const d = readFileSync(".data/" + key);
    return { value: open(d), etag: d.subarray(0, 12).toString("hex") };
  } catch (e: any) {
    if (e.code === "ENOENT") return {};
    throw e;
  }
}
async function save(name: string, value: unknown, etag?: string) {
  const key = path(name),
    data = seal(value);
  if (remote()) {
    try {
      await put(key, data, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: !!etag,
        ifMatch: etag,
        contentType: "application/octet-stream",
      });
      return true;
    } catch (e: any) {
      if (
        e instanceof BlobPreconditionFailedError ||
        /already exists|precondition/i.test(e.message)
      )
        return false;
      throw e;
    }
  }
  mkdirSync(".data", { recursive: true });
  try {
    if (
      readFileSync(".data/" + key)
        .subarray(0, 12)
        .toString("hex") !== etag
    )
      return false;
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
    if (etag) return false;
  }
  writeFileSync(".data/" + key, data);
  return true;
}
// A mutation may be replayed on conflict. Only perform reads inside it.
export async function change<T, R>(
  name: string,
  init: () => T,
  mutate: (data: T) => Promise<R> | R,
) {
  for (let i = 0; i < 16; i++) {
    const { value, etag } = await read<T>(name);
    const doc = value ?? init();
    const before = JSON.stringify(doc);
    const result = await mutate(doc);
    if (JSON.stringify(doc) === before || (await save(name, doc, etag)))
      return result;
    await delay(25 + Math.random() * 100 * (i + 1));
  }
  throw Error("Contention");
}
export async function tenants() {
  if (!remote())
    return readdirSync(".data")
      .filter((f) => f.startsWith("eval-"))
      .map((f) => f.slice(0, -4));
  const names: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: "eval-", cursor });
    names.push(...page.blobs.map((b) => b.pathname.slice(0, -4)));
    cursor = page.cursor;
  } while (cursor);
  return names;
}
