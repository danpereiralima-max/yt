import { NextResponse } from "next/server";
import { isCron } from "../../../lib/auth.js";
import { loadState, saveState, withLock } from "../../../lib/redis.js";
import { buildView, collect, minGapMs } from "../../../lib/engine.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req) {
  // Sem segredo, a chamada só coleta se já passou o intervalo mínimo (protege a cota).
  // Forçar uma coleta fora de hora (?force=1) exige o CRON_SECRET.
  const force = new URL(req.url).searchParams.get("force") === "1";
  if (force && !isCron(req)) return NextResponse.json({ ok: false, error: "force=1 exige o CRON_SECRET" }, { status: 401 });
  try {
    const out = await withLock(async () => {
      const state = await loadState();
      const now = Date.now();
      const gap = minGapMs(state.channels.length);
      const last = state.meta?.lastRun || 0;
      if (!force && now - last < gap - 60000) {
        return { ok: true, skipped: true, motivo: `próxima coleta em ${Math.ceil((gap - (now - last)) / 60000)} min (cota)` };
      }
      if (!state.channels.length) return { ok: true, skipped: true, motivo: "nenhum canal cadastrado" };
      const r = await collect(state, now);
      await saveState(state, buildView(state, now));
      return { ok: true, canais: state.channels.length, unidades: r.units, cotaHoje: state.meta.used, erros: r.errors };
    });
    if (out.busy) return NextResponse.json({ ok: true, skipped: true, motivo: "coleta já em andamento" });
    return NextResponse.json(out);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
