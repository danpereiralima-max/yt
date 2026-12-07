import { recentUploads, videoViews } from "./youtube.js";

export const SLOT = 5 * 60 * 1000; // 5 minutos
const H = 3600000;
const WIN = 48 * H;
const WIN_SLOTS = WIN / SLOT; // 576
const KEEP = WIN_SLOTS + 48; // guarda 52h
const UPLOADS_EVERY = H; // relê a lista de uploads 1x por hora
export const COLORS = ["#0f8f86", "#c2510c", "#c4237a", "#1d5fe0", "#7c3aed", "#0e7490", "#b45309", "#be123c"];

const r1 = (x) => Math.round(x * 10) / 10;

/** Dia da cota do YouTube (zera à meia-noite do horário do Pacífico). */
function quotaDay(t) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(t));
}

function budget() {
  return Number(process.env.QUOTA_BUDGET) || 9000;
}

/** Intervalo mínimo entre coletas para caber na cota diária. */
export function minGapMs(nChannels) {
  if (!nChannels) return 5 * 60 * 1000;
  const perRun = nChannels; // ~1 lote de videos.list por canal
  const fixed = nChannels * 24 + 50; // uploads 1x/h + folga para adicionar canais
  const runs = Math.max(1, Math.floor((budget() - fixed) / perRun));
  return Math.max(SLOT, Math.ceil(86400000 / runs));
}

function emptyCh(now) {
  const s0 = Math.floor(now / SLOT) - KEEP + 1;
  return { s0, m: [], n: [], c: [], last: null, pub: {}, pubAt: 0, firstAt: now };
}

function prune(cs, now) {
  const minSlot = Math.floor(now / SLOT) - KEEP + 1;
  if (cs.s0 < minSlot) {
    const drop = minSlot - cs.s0;
    cs.m.splice(0, drop);
    cs.n.splice(0, drop);
    cs.c.splice(0, drop);
    cs.s0 = minSlot;
  }
}

/** Espalha `views` no intervalo [a,b) entre os slots de 5 min, proporcional ao tempo. */
function spread(cs, a, b, views, arr, cover) {
  if (b <= a) return;
  const span = b - a;
  for (let s = Math.floor(a / SLOT); s <= Math.floor((b - 1) / SLOT); s++) {
    const i = s - cs.s0;
    if (i < 0) continue;
    const o = Math.min((s + 1) * SLOT, b) - Math.max(s * SLOT, a);
    if (o <= 0) continue;
    while (cs.m.length <= i) { cs.m.push(0); cs.n.push(0); cs.c.push(0); }
    cs[arr][i] = r1(cs[arr][i] + (views * o) / span);
    if (cover) cs.c[i] = Math.min(SLOT, cs.c[i] + o);
  }
}

/**
 * Faz uma coleta: relê uploads quando preciso, lê as views de todos os vídeos
 * e registra a diferença desde a coleta anterior.
 */
export async function collect(state, now = Date.now()) {
  state.meta ||= {};
  state.ch ||= {};
  const day = quotaDay(now);
  if (state.meta.day !== day) { state.meta.day = day; state.meta.used = 0; }
  let units = 0;
  const errors = {};

  // 1) lista de uploads (1 unidade por canal, no máximo 1x por hora)
  for (const c of state.channels) {
    const cs = (state.ch[c.id] ||= emptyCh(now));
    if (!cs.pubAt || now - cs.pubAt >= UPLOADS_EVERY) {
      try {
        cs.pub = await recentUploads(c.uploads);
        cs.pubAt = now;
      } catch (e) {
        errors[c.id] = e.message;
      }
      units++;
    }
  }

  // 2) views de todos os vídeos, em lotes de 50
  const ids = [...new Set(state.channels.flatMap((c) => Object.keys(state.ch[c.id]?.pub || {})))];
  let views = {};
  if (ids.length) {
    const r = await videoViews(ids);
    views = r.views;
    units += r.units;
  }

  // 3) diferença por canal
  for (const c of state.channels) {
    const cs = state.ch[c.id];
    if (!cs) continue;
    cs.err = errors[c.id] || null;
    if (cs.err) continue;
    prune(cs, now);
    const v = {};
    for (const id of Object.keys(cs.pub)) if (id in views) v[id] = views[id];
    const lastV = cs.last?.v;
    const lastT = cs.last?.t || 0;
    let delta = 0;
    for (const [id, n] of Object.entries(v)) {
      const pub = cs.pub[id] || 0;
      if (lastV && id in lastV) delta += Math.max(0, n - lastV[id]);
      else if (pub > now - WIN) spread(cs, Math.max(pub, now - WIN), now, n, "n", false); // vídeo novo: todas as views contam
    }
    if (lastV && now > lastT) spread(cs, lastT, now, delta, "m", true);
    cs.last = { t: now, v };
  }

  // apaga dados de canais removidos
  for (const id of Object.keys(state.ch)) if (!state.channels.some((c) => c.id === id)) delete state.ch[id];

  state.meta.used = (state.meta.used || 0) + units;
  state.meta.lastRun = now;
  return { units, errors };
}

/** Monta o que a página mostra: total 48h, 12 barras de 4h e 12 barras de 5 min. */
export function buildView(state, now = Date.now()) {
  const end = state.meta?.lastRun || now;
  const endSlot = Math.floor((end - 1) / SLOT);
  const startSlot = endSlot - WIN_SLOTS + 1;
  const channels = state.channels.map((c, idx) => {
    const cs = state.ch?.[c.id];
    const base = { id: c.id, title: c.title, handle: c.handle, thumb: c.thumb, color: c.color || COLORS[idx % COLORS.length], err: cs?.err || null };
    if (!cs || !cs.last) return { ...base, total: null, b4: [], b5: [], gapH: 0, since: null };
    const at = (arr, s) => { const i = s - cs.s0; return i >= 0 && i < arr.length ? arr[i] : 0; };
    let mv = 0, mc = 0;
    for (let s = startSlot; s <= endSlot; s++) { mv += at(cs.m, s); mc += at(cs.c, s); }
    const measured = mc >= 30 * 60 * 1000;
    const rate = measured ? mv / mc : 0;
    const b4 = [];
    let gap = 0, total = 0;
    for (let k = 0; k < 12; k++) {
      let m = 0, cov = 0;
      const s1 = startSlot + k * 48;
      for (let s = s1; s < s1 + 48; s++) { m += at(cs.m, s) + at(cs.n, s); cov += at(cs.c, s); }
      const g = Math.max(0, 48 * SLOT - cov);
      const f = rate * g;
      gap += g;
      total += m + f;
      b4.push({ t: s1 * SLOT, m: Math.round(m), f: Math.round(f) });
    }
    const b5 = [];
    for (let s = endSlot - 11; s <= endSlot; s++) b5.push({ t: s * SLOT, v: Math.round(at(cs.m, s) + at(cs.n, s)), ok: at(cs.c, s) > 0 });
    return {
      ...base,
      total: Math.round(total),
      b4,
      b5,
      gapH: Math.round(gap / H),
      measured,
      since: cs.firstAt,
      lastAt: cs.last.t,
    };
  });
  return {
    updatedAt: end,
    gapMin: Math.round(minGapMs(state.channels.length) / 60000),
    quota: { used: state.meta?.used || 0, budget: budget() },
    channels,
  };
}
