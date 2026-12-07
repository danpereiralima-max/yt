"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const POLL_MS = 30000;
const nf = new Intl.NumberFormat("pt-BR");
const fmtDT = (t) => {
  const d = new Date(t);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + ", " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};
const fmtH = (t) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const ago = (t, now) => {
  const m = Math.max(0, Math.round((now - t) / 60000));
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
};

function Bars({ items, small, onTip }) {
  const max = Math.max(1, ...items.map((b) => (b.m ?? b.v) + (b.f || 0)));
  return (
    <div className={"bars" + (small ? " sm" : "")} onPointerLeave={() => onTip(null)}>
      {items.map((b, k) => {
        const val = b.m ?? b.v;
        const tot = val + (b.f || 0);
        const span = small ? 5 * 60000 : 4 * 3600000;
        const label =
          `${new Date(b.t).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${fmtH(b.t)}–${fmtH(b.t + span)} · ${nf.format(tot)} views` +
          (b.f ? ` (${nf.format(b.f)} pela média)` : "") +
          (small && b.ok === false ? " · sem coleta" : "");
        return (
          <div key={k} className="bar" aria-label={label} onPointerMove={(e) => onTip(label, e.currentTarget)}>
            {b.f > 0 && <i className="f" style={{ height: (b.f / max) * 100 + "%" }} />}
            <i className={small && b.ok === false ? "no" : ""} style={{ height: (val / max) * 100 + "%" }} />
          </div>
        );
      })}
    </div>
  );
}

function Card({ c, admin, onRemove }) {
  const ref = useRef(null);
  const [tip, setTip] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const showTip = (text, el) => {
    if (!text || !el || !ref.current) return setTip(null);
    const cr = ref.current.getBoundingClientRect();
    const br = el.getBoundingClientRect();
    const x = Math.min(cr.width - 90, Math.max(90, br.left - cr.left + br.width / 2));
    setTip({ text, x, y: br.top - cr.top - 4 });
  };
  const lastHour = c.b5?.reduce((a, b) => a + b.v, 0) ?? 0;
  const thumb = c.thumb && c.thumb.startsWith("https://") ? c.thumb : null;
  const foot = [];
  if (c.lastAt) foot.push("até " + fmtDT(c.lastAt));
  if (c.total != null && c.gapH > 0) foot.push(`${c.gapH}h sem dado ${c.measured ? "preenchidas com a média" : "(ainda coletando)"}`);
  if (c.since && Date.now() - c.since < 48 * 3600000) foot.push("coletando desde " + fmtDT(c.since));

  return (
    <article className="card" ref={ref} id={"ch-" + c.id} style={{ "--c": c.color }}>
      <div className="hd">
        {thumb && <img src={thumb} alt="" referrerPolicy="no-referrer" />}
        <span className="nm" title={c.title}>{c.title}</span>
        <span className="tag">views 48h</span>
        {admin && (
          <button className="ib" type="button" aria-label={"Remover " + c.title} title="Remover canal" onClick={() => setConfirm(true)}>×</button>
        )}
      </div>
      <div className="bd">
        {confirm && (
          <div className="confirm">
            <span>Remover este canal e o histórico?</span>
            <button type="button" onClick={() => onRemove(c.id)}>Remover</button>
            <button type="button" onClick={() => setConfirm(false)}>Cancelar</button>
          </div>
        )}
        <div className="stat">
          <div>
            <small>{c.measured ? "Medido" : "Estimativa"}</small>
            <b>{c.total == null ? "—" : nf.format(c.total)}</b>
            <small>views em 48h</small>
          </div>
          <div className="hr">
            <small>última hora</small>
            <b>{c.total == null ? "—" : nf.format(lastHour)}</b>
          </div>
        </div>
        <div className="lbl"><span>Views por período de 4h</span></div>
        <Bars items={c.b4 || []} onTip={showTip} />
        <div className="ax"><span>−48h</span><span>−24h</span><span>agora</span></div>
        <div className="lbl"><span>Últimos 60 min (5 em 5 min)</span></div>
        <Bars items={c.b5 || []} small onTip={showTip} />
        <div className={"foot" + (c.err ? " err" : "")}>
          {c.err ? "Erro na última coleta: " + c.err : c.total == null ? "Aguardando a primeira coleta." : foot.join(" · ")}
        </div>
      </div>
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </article>
  );
}

export default function Page() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState({ t: "", err: false });
  const [pass, setPass] = useState("");
  const [admin, setAdmin] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/data", { cache: "no-store" });
      const j = await r.json();
      if (j.error) setMsg({ t: j.error, err: true });
      setData(j);
    } catch {
      setMsg({ t: "Sem conexão com o servidor. Tentando de novo…", err: true });
    }
  }, []);

  useEffect(() => {
    load();
    const a = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const b = setInterval(() => setNow(Date.now()), 15000);
    const onVis = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVis);
    try {
      const p = localStorage.getItem("v48_pass");
      if (p) { setPass(p); setAdmin(true); }
    } catch {}
    return () => { clearInterval(a); clearInterval(b); document.removeEventListener("visibilitychange", onVis); };
  }, [load]);

  const remember = (p) => { try { localStorage.setItem("v48_pass", p); } catch {} };
  const forget = () => { try { localStorage.removeItem("v48_pass"); } catch {} setAdmin(false); setPass(""); };

  async function add(e) {
    e.preventDefault();
    if (!input.trim()) return;
    setSending(true);
    setMsg({ t: "Buscando o canal no YouTube…", err: false });
    try {
      const r = await fetch("/api/channels", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-password": pass },
        body: JSON.stringify({ input }),
      });
      const j = await r.json();
      if (!r.ok) {
        if (r.status === 401) forget();
        setMsg({ t: j.error || "Não deu certo.", err: true });
      } else {
        remember(pass); setAdmin(true); setInput("");
        setMsg({ t: `${j.channel} adicionado. A primeira coleta já foi feita.`, err: false });
        load();
      }
    } catch {
      setMsg({ t: "Sem conexão com o servidor.", err: true });
    } finally {
      setSending(false);
    }
  }

  async function remove(id) {
    const r = await fetch("/api/channels?id=" + encodeURIComponent(id), { method: "DELETE", headers: { "x-admin-password": pass } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { if (r.status === 401) forget(); setMsg({ t: j.error || "Não consegui remover.", err: true }); return; }
    setMsg({ t: "Canal removido.", err: false });
    load();
  }

  const list = [...(data?.channels || [])].sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
  const stale = data?.updatedAt && now - data.updatedAt > Math.max(20, (data.gapMin || 5) * 3) * 60000;

  return (
    <div className="wrap">
      <div className="top">
        <div>
          <h1>Views nas últimas 48h</h1>
          <div className="sub">
            {data?.updatedAt ? (
              <>
                <span className={"live" + (stale ? " old" : "")} />
                <span>
                  coletado {ago(data.updatedAt, now)} · coleta a cada {data.gapMin} min · página atualiza a cada 30 s
                  {stale ? " · o cron parece parado" : ""}
                </span>
              </>
            ) : (
              <span>{data ? "Nenhuma coleta ainda" : "Carregando…"}</span>
            )}
          </div>
        </div>
        <div className="tools">
          <form className="add" onSubmit={add}>
            <input type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder="@canal, link ou ID" aria-label="Canal para adicionar" autoComplete="off" />
            {!admin && (
              <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Senha admin" aria-label="Senha de administrador" autoComplete="current-password" />
            )}
            <button className="pri" type="submit" disabled={sending || !pass}>Adicionar</button>
          </form>
          {admin && <button type="button" onClick={forget}>Sair</button>}
        </div>
      </div>
      <div className={"msg" + (msg.err ? " err" : "")} role="status">{msg.t}</div>
      <div className="grid">
        {data && !list.length && (
          <div className="empty">
            <strong>Nenhum canal ainda</strong>
            Digite o @ de um canal e a senha de administrador acima e clique em Adicionar.
          </div>
        )}
        {list.map((c) => <Card key={c.id} c={c} admin={admin} onRemove={remove} />)}
      </div>
      <div className="legend">
        <span><i className="sw" />medido</span>
        <span><i className="sw f" />horas sem coleta, preenchidas com a média</span>
        {data?.quota && <span>cota do YouTube hoje: {nf.format(data.quota.used)} de {nf.format(data.quota.budget)} unidades</span>}
      </div>
    </div>
  );
}
