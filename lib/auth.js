import { timingSafeEqual } from "node:crypto";

function same(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

export function isAdmin(req) {
  const pass = process.env.ADMIN_PASSWORD;
  return !!pass && same(req.headers.get("x-admin-password"), pass);
}

/** Aceita "Authorization: Bearer <CRON_SECRET>" (cron da Vercel) ou ?key=<CRON_SECRET> (cron-job.org). */
export function isCron(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  const key = new URL(req.url).searchParams.get("key");
  return same(auth.replace(/^Bearer\s+/i, ""), secret) || same(key, secret);
}
