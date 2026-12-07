import { NextResponse } from "next/server";
import { isAdmin } from "../../../lib/auth.js";
import { loadState, saveState, withLock } from "../../../lib/redis.js";
import { buildView, collect, COLORS } from "../../../lib/engine.js";
import { resolveChannel } from "../../../lib/youtube.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const denied = () => NextResponse.json({ error: "Senha de administrador incorreta." }, { status: 401 });
const busy = () => NextResponse.json({ error: "Uma coleta está em andamento. Tente de novo em alguns segundos." }, { status: 409 });

/** Confere a senha sem mudar nada. */
export async function GET(req) {
  return isAdmin(req) ? NextResponse.json({ ok: true }) : denied();
}

/** Adiciona um canal: { input: "@canal" | link | UC... } */
export async function POST(req) {
  if (!isAdmin(req)) return denied();
  const { input } = await req.json().catch(() => ({}));
  try {
    const out = await withLock(async () => {
      const state = await loadState();
      const info = await resolveChannel(input);
      if (state.channels.some((c) => c.id === info.id)) return { status: 409, body: { error: "Esse canal já está no painel." } };
      const used = new Set(state.channels.map((c) => c.color));
      const color = COLORS.find((c) => !used.has(c)) || COLORS[state.channels.length % COLORS.length];
      state.channels.push({ ...info, color, addedAt: Date.now() });
      state.meta ||= {};
      state.meta.used = (state.meta.used || 0) + 1;
      const now = Date.now();
      await collect(state, now); // primeira foto já entra agora
      await saveState(state, buildView(state, now));
      return { status: 200, body: { ok: true, channel: info.title } };
    });
    if (out.busy) return busy();
    return NextResponse.json(out.body, { status: out.status });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}

/** Remove um canal: ?id=UC... */
export async function DELETE(req) {
  if (!isAdmin(req)) return denied();
  const id = new URL(req.url).searchParams.get("id");
  try {
    const out = await withLock(async () => {
      const state = await loadState();
      state.channels = state.channels.filter((c) => c.id !== id);
      delete state.ch?.[id];
      await saveState(state, buildView(state));
      return { ok: true };
    });
    if (out.busy) return busy();
    return NextResponse.json(out);
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
