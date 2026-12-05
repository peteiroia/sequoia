// Sequoia · cotización al momento, mínimo y máximo del día y si el mercado está abierto (Yahoo Finance)
// GET /api/cotizacion?s=ITX.MC,NVDA,GC=F   (hasta 30 símbolos)
const UA = { "User-Agent": "Mozilla/5.0 (Sequoia app)" };

async function uno(sym) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=5m&includePrePost=false`, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const m = (await r.json())?.chart?.result?.[0]?.meta;
  if (!m || !(m.regularMarketPrice > 0)) throw new Error("sin datos");
  const reg = m.currentTradingPeriod?.regular, ahora = Date.now() / 1000;
  const abierto = !!reg && ahora >= reg.start && ahora < reg.end && ahora - (m.regularMarketTime || 0) < 3600;
  return {
    p: m.regularMarketPrice, hi: m.regularMarketDayHigh ?? null, lo: m.regularMarketDayLow ?? null,
    prev: m.chartPreviousClose ?? m.previousClose ?? null, hora: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null,
    abierto, cierre: reg ? new Date(reg.end * 1000).toISOString() : null, apertura: reg ? new Date(reg.start * 1000).toISOString() : null,
    bolsa: m.exchangeName || null, cur: m.currency || null,
  };
}

module.exports = async (req, res) => {
  const syms = String(req.query.s || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 30);
  if (!syms.length) return res.status(400).json({ error: "Faltan símbolos" });
  const out = {};
  await Promise.all(syms.map(async (s) => { try { out[s] = await uno(s); } catch (e) { out[s] = { error: e.message }; } }));
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
  return res.status(200).json({ at: new Date().toISOString(), datos: out });
};
