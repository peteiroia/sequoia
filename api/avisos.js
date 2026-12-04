// Sequoia · envía los avisos al móvil cuando un valor que sigues entra en zona de compra o de venta.
// Lo llama GitHub Actions tras actualizar las cotizaciones: /api/avisos?mk=ES|US&key=AVISOS_KEY
const { kv } = require("./_kv");
let webpush = null;
try { webpush = require("web-push"); } catch {}

const fmt = (v, cur) => v.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: v < 10 ? 3 : 2 }) + (cur === "USD" ? " $" : " €");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.AVISOS_KEY || req.query.key !== process.env.AVISOS_KEY) return res.status(401).json({ error: "No autorizado" });
  if (!webpush || !process.env.VAPID_PUBLIC || !process.env.VAPID_PRIVATE) return res.status(500).json({ error: "Faltan las claves VAPID" });
  webpush.setVapidDetails("mailto:avisos@sequoia.app", process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);
  const mk = req.query.mk === "US" ? "US" : "ES";
  const host = `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
  const sen = await (await fetch(`${host}/data/senales.json?ts=${Date.now()}`)).json();
  const cambios = (sen.cambios || []).filter((c) => c.mk === mk);
  if (!cambios.length) return res.status(200).json({ ok: true, enviados: 0, cambios: 0 });

  const ids = (await kv("SMEMBERS", "subs")) || [];
  let enviados = 0, borrados = 0;
  for (const id of ids) {
    const raw = await kv("GET", id);
    if (!raw) { await kv("SREM", "subs", id); continue; }
    const { sub, tickers, w = 0 } = JSON.parse(raw);
    for (const c of cambios.filter((c) => tickers.includes(c.t) && (c.w ?? 0) === w)) {
      const compra = c.zona === "compra";
      const payload = JSON.stringify({
        title: `Sequoia · ${c.n}`,
        body: compra
          ? `Entra en zona teórica de compra: ${fmt(c.p, c.cur)} (por debajo de ${fmt(c.buy, c.cur)}).`
          : `Entra en zona teórica de venta: ${fmt(c.p, c.cur)} (por encima de ${fmt(c.sell, c.cur)}).`,
        tag: `sequoia-${c.t}`,
        url: `./#${c.mk === "US" ? "us" : "es"}/${c.t}`,
      });
      try { await webpush.sendNotification(sub, payload); enviados++; }
      catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { await kv("DEL", id); await kv("SREM", "subs", id); borrados++; break; } }
    }
  }
  return res.status(200).json({ ok: true, enviados, borrados, cambios: cambios.length });
};
