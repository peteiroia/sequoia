// Sequoia · últimas noticias de un valor (titulares de Google Noticias; la app enlaza a la web del medio)
// GET /api/noticias?q=Inditex&t=ITX&mk=ES
const UA = { "User-Agent": "Mozilla/5.0 (Sequoia app)" };
const limpia = (x) => (x || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#\d+;/g, " ").replace(/\s+/g, " ").trim();

async function buscar(q, hl, gl) {
  const u = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${hl}&gl=${gl}&ceid=${gl}:${hl.split("-")[0]}`;
  const r = await fetch(u, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const xml = await r.text(), out = [];
  for (const m of xml.matchAll(/<item>[\s\S]*?<\/item>/g)) {
    const it = m[0], g = (tag) => (it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1];
    const fuente = limpia(g("source"));
    let t = limpia(g("title"));
    if (fuente && t.endsWith(" - " + fuente)) t = t.slice(0, -(fuente.length + 3));
    const url = limpia(g("link")), d = Date.parse(limpia(g("pubDate")));
    if (t && /^https?:/.test(url)) out.push({ t, url, f: fuente || "Google Noticias", d: isFinite(d) ? new Date(d).toISOString() : null });
  }
  return out.sort((a, b) => (b.d || "").localeCompare(a.d || ""));
}

module.exports = async (req, res) => {
  const q = String(req.query.q || "").slice(0, 80).trim(), t = String(req.query.t || "").slice(0, 12), mk = String(req.query.mk || "");
  if (!q) return res.status(400).json({ error: "Falta la empresa" });
  try {
        const extra = mk === "MP" ? " precio" : mk === "US" && t ? ` ${t} acciones` : " bolsa";
    // solo noticias en español (edición española de Google Noticias); si hay pocas, se amplía el plazo
    let items = await buscar(`"${q}"${extra} when:14d`, "es", "ES");
    if (items.length < 3) items = items.concat(await buscar(`"${q}" when:30d`, "es", "ES").catch(() => []));
    if (items.length < 3) items = items.concat(await buscar(`${q}${mk === "MP" ? "" : " acciones"}`, "es", "ES").catch(() => []));
    const vistos = new Set(), top = [];
    for (const n of items) { const k = n.t.toLowerCase().slice(0, 50); if (vistos.has(k)) continue; vistos.add(k); top.push(n); if (top.length === 3) break; }
    res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=3600");
    return res.status(200).json({ q, items: top });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "No se han podido cargar las noticias", detalle: e.message });
  }
};
