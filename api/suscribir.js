// Sequoia · guarda en qué valores quiere avisos este iPhone (solo los tickers, nunca importes ni nº de acciones)
const crypto = require("crypto");
const { kv } = require("./_kv");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") return res.status(200).json({ vapid: process.env.VAPID_PUBLIC || null });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const sub = body.sub;
    if (!sub || typeof sub.endpoint !== "string" || !/^https:\/\//.test(sub.endpoint)) return res.status(400).json({ error: "Suscripción no válida" });
    const id = "sub:" + crypto.createHash("sha256").update(sub.endpoint).digest("hex").slice(0, 32);
    if (req.method === "DELETE") { await kv("DEL", id); await kv("SREM", "subs", id); return res.status(200).json({ ok: true }); }
    const tickers = (Array.isArray(body.tickers) ? body.tickers : []).filter((t) => /^[A-Z]{1,6}$/.test(t)).slice(0, 100);
    const w = [0, 10, 20, 30, 40, 50].includes(+body.w) ? +body.w : 0;
    await kv("SET", id, JSON.stringify({ sub, tickers, w, at: Date.now() }));
    await kv("SADD", "subs", id);
    return res.status(200).json({ ok: true, tickers });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};
