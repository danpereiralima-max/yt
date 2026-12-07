import { Redis } from "@upstash/redis";

let client = null;

export function redis() {
  if (client) return client;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Redis não configurado: ligue o Upstash Redis no painel da Vercel.");
  client = new Redis({ url, token });
  return client;
}

export const KEY_STATE = "v48:state";
export const KEY_VIEW = "v48:view";
export const KEY_LOCK = "v48:lock";

export async function withLock(fn) {
  const r = redis();
  const ok = await r.set(KEY_LOCK, String(Date.now()), { nx: true, ex: 120 });
  if (!ok) return { busy: true };
  try {
    return await fn();
  } finally {
    await r.del(KEY_LOCK);
  }
}

export async function loadState() {
  const s = await redis().get(KEY_STATE);
  return s && typeof s === "object" ? s : { meta: {}, channels: [], ch: {} };
}

export async function saveState(state, view) {
  const r = redis();
  const p = r.pipeline();
  p.set(KEY_STATE, state);
  p.set(KEY_VIEW, view);
  await p.exec();
}
