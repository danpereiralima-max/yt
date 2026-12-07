const API = "https://www.googleapis.com/youtube/v3";

function key() {
  const k = process.env.YOUTUBE_API_KEY;
  if (!k) throw new Error("Falta a variável YOUTUBE_API_KEY.");
  return k;
}

async function yt(path, params) {
  const q = new URLSearchParams({ ...params, key: key() });
  const res = await fetch(`${API}/${path}?${q}`, { cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = body?.error?.errors?.[0]?.reason || res.status;
    const err = new Error(`YouTube API: ${body?.error?.message || res.statusText} (${reason})`);
    err.reason = reason;
    throw err;
  }
  return body;
}

/** Aceita @handle, link do canal ou ID UC... Custa 1 unidade. */
export async function resolveChannel(input) {
  const s = String(input || "").trim();
  let m;
  let params;
  if ((m = s.match(/youtube\.com\/channel\/(UC[\w-]{22})/i)) || (m = s.match(/^(UC[\w-]{22})$/))) {
    params = { id: m[1] };
  } else {
    m = s.match(/youtube\.com\/(@[\w.\-]+)/i);
    let h = m ? m[1] : s;
    if (!h.startsWith("@")) h = "@" + h;
    if (!/^@[\w.\-]{2,100}$/.test(h)) throw new Error("Digite um @handle, um link do canal ou um ID que começa com UC.");
    params = { forHandle: h };
  }
  const data = await yt("channels", { part: "snippet,contentDetails", ...params });
  const c = data.items?.[0];
  if (!c) throw new Error("Canal não encontrado no YouTube.");
  return {
    id: c.id,
    title: c.snippet?.title || c.id,
    handle: c.snippet?.customUrl || "",
    thumb: c.snippet?.thumbnails?.default?.url || "",
    uploads: c.contentDetails?.relatedPlaylists?.uploads,
  };
}

/** Últimos 50 uploads do canal (inclui Shorts e lives). Custa 1 unidade. */
export async function recentUploads(uploadsPlaylist) {
  const data = await yt("playlistItems", { part: "contentDetails", playlistId: uploadsPlaylist, maxResults: "50" });
  const pub = {};
  for (const it of data.items || []) {
    const id = it.contentDetails?.videoId;
    if (id) pub[id] = Date.parse(it.contentDetails.videoPublishedAt) || 0;
  }
  return pub;
}

/** Views atuais de vários vídeos, 50 por chamada. Custa 1 unidade por lote. */
export async function videoViews(ids) {
  const out = {};
  let units = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const data = await yt("videos", { part: "statistics", id: chunk.join(","), maxResults: "50" });
    units++;
    for (const v of data.items || []) out[v.id] = Number(v.statistics?.viewCount) || 0;
  }
  return { views: out, units };
}
