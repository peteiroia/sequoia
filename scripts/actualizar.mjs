// Sequoia · actualización diaria (la ejecuta GitHub Actions tras el cierre de mercado)
// 1) Cierres diarios de 5 años de cada valor → data/s/<t>.json (uno por valor, se cargan al abrir su gráfico)
// 2) Resumen ligero para las listas (precio, medias, RSI, volatilidad) → data/resumen.json
// 3) Valoración automática del resto del S&P 500 con datos de Yahoo Finance → data/auto.json
// 4) Precio objetivo de analistas → data/analistas.json · historia del valor fundamental → data/historial.json
import { readFile, writeFile, mkdir } from "node:fs/promises";

const UA = { "User-Agent": "Mozilla/5.0 (Sequoia app; +https://github.com/peteiroia/sequoia)" };
const leer = async (f, d) => { try { return JSON.parse(await readFile(f, "utf8")); } catch { return d; } };
const val = await leer("data/valoraciones.json", { empresas: [] });
const sp = await leer("data/sp500.json", { empresas: [] });
const autoPrevio = Object.fromEntries((await leer("data/auto.json", { empresas: [] })).empresas.map((e) => [e.t, e]));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const dia = (ts, tz) => new Date((ts + (tz || 0)) * 1000).toISOString().slice(0, 10);
const hoy = new Date().toISOString().slice(0, 10);
const sumaDias = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const r3 = (x) => Math.round(x * 1000) / 1000;
await mkdir("data/s", { recursive: true });

async function getJSON(u, h = {}) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(u, { headers: { ...UA, ...h } });
    if (r.ok) return r.json();
    if (r.status === 429 || r.status >= 500) { await espera(2000 * (i + 1)); continue; }
    throw new Error(`HTTP ${r.status}`);
  }
  throw new Error("sin respuesta");
}
async function yahoo(sym) {
  const j = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5y&interval=1d&includePrePost=false`);
  const res = j?.chart?.result?.[0];
  const ts = res?.timestamp || [], cl = res?.indicators?.quote?.[0]?.close || [];
  const off = res?.meta?.gmtoffset || 0, out = [];
  ts.forEach((t, i) => { if (cl[i] != null && isFinite(cl[i])) out.push([dia(t, off), r3(cl[i])]); });
  if (out.length < 5) throw new Error(`Yahoo ${sym}: pocos datos`);
  return out;
}

// ---------- parámetros por sector (S&P 500 automático) ----------
const SEC = { // roe, g, r, gt, m
  staples: [0.40, 0.04, 0.075, 0.03, 0.20], pharma: [0.30, 0.04, 0.08, 0.025, 0.25], medtech: [0.18, 0.07, 0.08, 0.03, 0.20],
  bank: [0.13, 0.05, 0.10, 0.03, 0.25], invbank: [0.14, 0.06, 0.105, 0.03, 0.30], semi: [0.30, 0.10, 0.10, 0.03, 0.30],
  software: [0.30, 0.12, 0.09, 0.03, 0.30], tech: [0.30, 0.06, 0.085, 0.03, 0.20], industrial: [0.30, 0.06, 0.09, 0.03, 0.25],
  defense: [0.30, 0.06, 0.08, 0.03, 0.20], energy: [0.12, 0.02, 0.09, 0.01, 0.35], utility: [0.15, 0.06, 0.075, 0.025, 0.20],
  telecom: [0.15, 0.01, 0.085, 0.01, 0.25], retail: [0.40, 0.06, 0.08, 0.03, 0.20], media: [0.20, 0.05, 0.09, 0.025, 0.25],
  health: [0.18, 0.06, 0.085, 0.03, 0.25], fin: [0.25, 0.08, 0.09, 0.03, 0.25], materials: [0.15, 0.04, 0.09, 0.025, 0.30],
  reit: [null, 0.04, 0.08, 0.025, 0.25],
};
const SECN = { "Information Technology": "Tecnología", "Communication Services": "Comunicación", "Consumer Discretionary": "Consumo cíclico",
  "Consumer Staples": "Consumo básico", Energy: "Energía", Financials: "Finanzas", "Health Care": "Salud", Industrials: "Industria",
  Materials: "Materiales", "Real Estate": "Inmobiliario (REIT)", Utilities: "Eléctricas y agua" };
function grupo(gs, gi) {
  if (gs === "Information Technology") return /Semiconductor/.test(gi) ? "semi" : /Software/.test(gi) ? "software" : "tech";
  if (gs === "Communication Services") return /Telecommunication/.test(gi) ? "telecom" : "media";
  if (gs === "Consumer Discretionary") return "retail";
  if (gs === "Consumer Staples") return "staples";
  if (gs === "Energy") return "energy";
  if (gs === "Financials") return /Banks/.test(gi) ? "bank" : /Investment Banking/.test(gi) ? "invbank" : "fin";
  if (gs === "Health Care") return /Pharma|Biotech/.test(gi) ? "pharma" : /Equipment|Supplies|Life Sciences/.test(gi) ? "medtech" : "health";
  if (gs === "Industrials") return /Aerospace/.test(gi) ? "defense" : "industrial";
  if (gs === "Materials") return "materials";
  if (gs === "Real Estate") return "reit";
  if (gs === "Utilities") return "utility";
  return "industrial";
}
// mismo modelo que scripts/valorar.py
function valorar(e0, roe, g1, r, gt, n1 = 5, n2 = 5) {
  let pv = 0, e = e0;
  for (let t = 1; t <= n1 + n2; t++) {
    const g = t <= n1 ? g1 : g1 + ((gt - g1) * (t - n1)) / n2;
    e *= 1 + g; const conv = roe == null ? 1 : Math.max(0, 1 - g / roe);
    pv += (e * conv) / (1 + r) ** t;
  }
  const convt = roe == null ? 1 : 1 - gt / roe;
  return pv + (e * (1 + gt) * convt) / (r - gt) / (1 + r) ** (n1 + n2);
}

// ---------- 1) cotizaciones ----------
const todas = [...val.empresas, ...sp.empresas.map((x) => ({ t: x.t, y: x.t, mk: "US", auto: x }))];
const series = {}, fallos = [];
for (const e of todas) {
  try { let s = await yahoo(e.y); if (e.div) s = s.map(([d, v]) => [d, r3(v / e.div)]); series[e.t] = s; }
  catch (err) { fallos.push(`${e.t}: ${err.message}`); const p = await leer(`data/s/${e.t}.json`, null); if (p) series[e.t] = p; }
  await espera(120);
}
const fx = {};
try { fx.EURUSD = await yahoo("EURUSD=X"); } catch (err) { fallos.push(`EURUSD: ${err.message}`); fx.EURUSD = (await leer("data/resumen.json", {})).fx?.EURUSD; }
const eurusd = fx.EURUSD ? fx.EURUSD[fx.EURUSD.length - 1][1] : null;

// Clima de mercado: volatilidad (VIX) y caídas de los índices, para avisar de incertidumbre
const mercado = {};
for (const [k, sym] of [["vix", "^VIX"], ["sp", "^GSPC"], ["ndx", "^NDX"], ["ibex", "^IBEX"]]) {
  try {
    const s = await yahoo(sym), c = s.map((x) => x[1]), n = c.length, u = c[n - 1];
    const max52 = Math.max(...c.slice(-252));
    mercado[k] = { p: u, f: s[n - 1][0], d1: r3((u / c[n - 2] - 1) * 100), d5: r3((u / c[Math.max(0, n - 6)] - 1) * 100),
      dd: r3((u / max52 - 1) * 100), m200: r3(c.slice(-200).reduce((a, b) => a + b, 0) / Math.min(200, n)) };
  } catch (err) { fallos.push(`${k}: ${err.message}`); }
  await espera(120);
}

// ---------- 2) Yahoo con sesión (analistas, fundamentales) ----------
const anPrev = await leer("data/analistas.json", {});
let analistas = anPrev.datos || {};
const anHist = anPrev.hist || {}; // historia del precio objetivo medio (un punto cada vez que cambia)
let historial = (await leer("data/historial.json", {})).datos || {};
const auto = [];
let anOk = 0, hOk = 0, aOk = 0;
try {
  const r0 = await fetch("https://fc.yahoo.com", { headers: UA, redirect: "manual" });
  const ck = (r0.headers.getSetCookie ? r0.headers.getSetCookie() : [r0.headers.get("set-cookie") || ""]).map((c) => c.split(";")[0]).filter(Boolean).join("; ");
  const crumb = await (await fetch("https://query2.finance.yahoo.com/v1/test/getcrumb", { headers: { ...UA, cookie: ck } })).text();
  if (!crumb || crumb.length > 40 || /</.test(crumb)) throw new Error("sin crumb");
  const H = { cookie: ck }, C = `crumb=${encodeURIComponent(crumb)}`;

  // fechas para la historia del valor: trimestral hacia atrás y semanal desde la valoración
  const fechasDesde = (base) => {
    const f = [];
    for (let y = +hoy.slice(0, 4) - 5; y <= +hoy.slice(0, 4); y++) for (const md of ["03-31", "06-30", "09-30", "12-31"]) { const d = `${y}-${md}`; if (d < base && d >= sumaDias(hoy, -1830)) f.push(d); }
    for (let d = base; d <= hoy; d = sumaDias(d, 7)) f.push(d);
    if (f[f.length - 1] !== hoy) f.push(hoy);
    return f;
  };
  async function beneficios(sym) {
    const p2 = Math.floor(Date.now() / 1000), p1 = p2 - 7 * 365 * 86400;
    const tipos = ["quarterlyNetIncomeCommonStockholders", "annualNetIncomeCommonStockholders", "quarterlyNetIncome", "annualNetIncome"];
    const j = await getJSON(`https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(sym)}?type=${tipos.join(",")}&period1=${p1}&period2=${p2}&${C}`, H);
    const res = j?.timeseries?.result || [];
    const get = (k) => (res.find((x) => x?.meta?.type?.[0] === k)?.[k] || []).filter((x) => x && x.reportedValue && isFinite(x.reportedValue.raw)).map((x) => [x.asOfDate, x.reportedValue.raw]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    let q = get(tipos[0]); if (q.length < 4) q = get(tipos[2]);
    let a = get(tipos[1]); if (a.length < 2) a = get(tipos[3]);
    // beneficio de 12 meses conocido en la fecha d (se publica ~45 días después del cierre del periodo)
    return (d) => {
      const qq = q.filter(([f]) => sumaDias(f, 45) <= d);
      if (qq.length >= 4) { const u = qq.slice(-4); if (Date.parse(u[3][0]) - Date.parse(u[0][0]) < 300 * 864e5) return u.reduce((s, x) => s + x[1], 0); }
      const aa = a.filter(([f]) => sumaDias(f, 60) <= d); return aa.length ? aa[aa.length - 1][1] : null;
    };
  }
  function historia(t, fv, ttm, base) {
    const b0 = ttm(base); if (!(b0 > 0)) return;
    const pts = [];
    for (const d of fechasDesde(base)) {
      const v = ttm(d); if (v == null) continue;
      const f = r3(fv * Math.min(2.5, Math.max(0.15, v / b0)));
      if (!pts.length || Math.abs(pts[pts.length - 1][1] / f - 1) > 0.001) pts.push([d, f]);
    }
    if (pts.length) { historial[t] = pts; hOk++; }
  }
  const anotarAnalistas = (t, fd) => {
    const m = fd?.targetMeanPrice?.raw;
    if (m > 0) { analistas[t] = { m: r3(m), n: fd?.numberOfAnalystOpinions?.raw || null, hi: fd?.targetHighPrice?.raw ?? null, lo: fd?.targetLowPrice?.raw ?? null }; anOk++; }
  };

  // 2a) valores con valoración propia (IBEX, S&P 100 y no cotizadas)
  for (const e of val.empresas) {
    if (e.mk === "MP") continue;
    try { const j = await getJSON(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(e.y)}?modules=financialData&${C}`, H);
      anotarAnalistas(e.t, j?.quoteSummary?.result?.[0]?.financialData); } catch {}
    try { historia(e.t, e.fv, await beneficios(e.y), val.fecha_valoracion); } catch {}
    await espera(120);
  }

  // 2b) resto del S&P 500: valoración automática con el mismo modelo
  for (const x of sp.empresas) {
    try {
      const j = await getJSON(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(x.t)}?modules=financialData,defaultKeyStatistics,price&${C}`, H);
      const q = j?.quoteSummary?.result?.[0] || {};
      const fd = q.financialData || {}, ks = q.defaultKeyStatistics || {}, pr = q.price || {};
      anotarAnalistas(x.t, fd);
      const s = series[x.t], p = s ? s[s.length - 1][1] : pr.regularMarketPrice?.raw;
      const sh = (pr.marketCap?.raw && p ? pr.marketCap.raw / p : null) || ks.sharesOutstanding?.raw;
      const g0 = grupo(x.gs, x.gi); let [roe, g, r, gt, m] = SEC[g0];
      const ni = ks.netIncomeToCommon?.raw, fw = ks.forwardEps?.raw;
      let E = null, base, conf = "automática";
      if (g0 === "reit") { const ocf = fd.operatingCashflow?.raw; if (ocf > 0) { E = ocf * 0.75; base = `Caja de las operaciones × 0,75 (${Math.round(ocf / 1e6).toLocaleString("es-ES")} M$)`; } }
      else if (ni > 0 && fw > 0 && sh) { E = (ni + fw * sh) / 2; base = `Media del beneficio de 12 meses (${Math.round(ni / 1e6).toLocaleString("es-ES")} M$) y del previsto (${Math.round((fw * sh) / 1e6).toLocaleString("es-ES")} M$)`; }
      else if (ni > 0) { E = ni; base = `Beneficio de 12 meses: ${Math.round(ni / 1e6).toLocaleString("es-ES")} M$`; }
      else if (fw > 0 && sh) { E = fw * sh * 0.8; base = `Sin beneficio en 12 meses; 80% del beneficio previsto (${Math.round((fw * sh) / 1e6).toLocaleString("es-ES")} M$)`; conf = "baja"; }
      if (roe != null) { const re = fd.returnOnEquity?.raw; if (re > 0) roe = Math.min(1, Math.max(0.08, re)); if (g >= roe) g = roe * 0.6; }
      let fv = null, pes = null, opt = null;
      if (E > 0 && sh) {
        const f = (e_, g_, r_, gt_) => valorar(e_, roe, g_, r_, gt_) / sh;
        fv = f(E, g, r, gt); pes = f(E * 0.9, Math.max(g - 0.03, 0), r + 0.0075, Math.max(gt - 0.005, 0)); opt = f(E * 1.05, g + 0.02, r - 0.0075, gt);
      }
      const cur = pr.currency || "USD";
      const e = { t: x.t, y: x.t, n: x.n, mk: "US", cur: cur === "USD" ? "USD" : "USD", sec: SECN[x.gs] || x.gs, sub: x.gi, auto: 1,
        fv: fv && r3(fv), pes: pes && r3(pes), opt: opt && r3(opt), m, buy: fv && r3(fv * (1 - m)), sell: fv && r3(fv * (1 + m)), g, r,
        base: base ? base + ". Valoración automática con parámetros del sector" : "Sin beneficios: solo análisis técnico y de analistas",
        risk: "Valoración automática: revisar antes de usar", conf: fv ? conf : "sin valor fundamental", p0: p ?? null };
      auto.push(e); aOk++;
      if (fv) { try { historia(x.t, fv, await beneficios(x.t), hoy); } catch {} }
    } catch (err) { if (autoPrevio[x.t]) auto.push(autoPrevio[x.t]); fallos.push(`${x.t} (auto): ${err.message}`); }
    await espera(150);
  }
} catch (err) {
  fallos.push(`Yahoo con sesión: ${err.message}`);
  for (const x of sp.empresas) if (autoPrevio[x.t]) auto.push(autoPrevio[x.t]);
}

// ---------- 3) resumen y series ----------
const media = (c, n, k = c.length) => (k >= n ? c.slice(k - n, k).reduce((a, b) => a + b, 0) / n : null);
const resumen = {};
for (const [t, s] of Object.entries(series)) {
  const c = s.map((x) => x[1]);
  let rsi = null;
  if (c.length > 15) { let g = 0, l = 0;
    for (let i = 1; i <= 14; i++) { const d = c[i] - c[i - 1]; d > 0 ? (g += d) : (l -= d); } g /= 14; l /= 14;
    for (let i = 15; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14; }
    rsi = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  let sig = null;
  if (c.length > 60) { const r = []; for (let i = Math.max(1, c.length - 252); i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]));
    const mu = r.reduce((a, b) => a + b, 0) / r.length; sig = Math.sqrt(r.reduce((a, b) => a + (b - mu) ** 2, 0) / (r.length - 1)) * Math.sqrt(126); }
  resumen[t] = { p: c[c.length - 1], f: s[s.length - 1][0], m50: media(c, 50) && r3(media(c, 50)), m200: media(c, 200) && r3(media(c, 200)),
    rsi: rsi && Math.round(rsi * 10) / 10, sig: sig && Math.round(sig * 1e4) / 1e4 };
  await writeFile(`data/s/${t}.json`, JSON.stringify(s));
}

// Control de calidad: un salto de más del 25% en un día (últimas sesiones) se marca para revisar
const avisosCalidad = [];
for (const [t, s] of Object.entries(series)) for (let i = Math.max(1, s.length - 5); i < s.length; i++) {
  const v = s[i][1] / s[i - 1][1] - 1; if (Math.abs(v) > 0.25) avisosCalidad.push(`${t} ${s[i][0]}: ${(v * 100).toFixed(1)}%`);
}

// ---------- noticias de mercados (titulares de RSS; se enlaza a la fuente) ----------
const FEEDS = [
  ["Expansión", "https://e00-expansion.uecdn.es/rss/mercados.xml"],
  ["Cinco Días", "https://feeds.elpais.com/mrss-s/pages/ep/site/cincodias.elpais.com/section/mercados/portada"],
  ["elEconomista", "https://www.eleconomista.es/rss/rss-mercados.php"],
  ["Europa Press", "https://www.europapress.es/rss/rss.aspx?ch=00194"],
  ["Yahoo Finance", "https://finance.yahoo.com/news/rssindex"],
];
const limpia = (x) => (x || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const porFuente = [];
for (const [f, u] of FEEDS) {
  try {
    const r = await fetch(u, { headers: UA }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const xml = await r.text(), items = [];
    for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)) {
      const it = m[0], g = (tag) => (it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\/${tag}>`)) || [])[1];
      const t = limpia(g("title")), url = limpia(g("link")) || (it.match(/<link[^>]*href="([^"]+)"/) || [])[1], d = Date.parse(limpia(g("pubDate")) || limpia(g("dc:date")));
      if (t && url && /^https?:/.test(url)) items.push({ t, url, f, d: isFinite(d) ? new Date(d).toISOString() : null });
    }
    items.sort((a, b) => (b.d || "").localeCompare(a.d || ""));
    if (items.length) porFuente.push(items.slice(0, 6));
  } catch (err) { fallos.push(`Noticias ${f}: ${err.message}`); }
  await espera(150);
}
// las más recientes alternando fuentes, sin repetir titulares
const noticias = [], vistos = new Set();
for (let i = 0; noticias.length < 5 && i < 6; i++) for (const l of porFuente) {
  const n = l[i]; if (!n || noticias.length >= 5) continue;
  const k = n.t.toLowerCase().slice(0, 60); if (vistos.has(k)) continue; vistos.add(k); noticias.push(n);
}
noticias.sort((a, b) => (b.d || "").localeCompare(a.d || ""));
if (noticias.length) await writeFile("data/noticias.json", JSON.stringify({ actualizado: new Date().toISOString(), items: noticias }));

const ahora = new Date().toISOString();
await writeFile("data/resumen.json", JSON.stringify({ actualizado: ahora, eurusd, fx, mercado, datos: resumen }));
await writeFile("data/auto.json", JSON.stringify({ actualizado: ahora, empresas: auto }));
for (const [t, a] of Object.entries(analistas)) {
  const h = (anHist[t] = anHist[t] || []), u = h[h.length - 1];
  if (!u || Math.abs(u[1] / a.m - 1) > 0.0005) { if (u && u[0] === hoy) h[h.length - 1] = [hoy, a.m]; else h.push([hoy, a.m]); }
}
await writeFile("data/analistas.json", JSON.stringify({ actualizado: ahora, nuevos: anOk, datos: analistas, hist: anHist }));
await writeFile("data/historial.json", JSON.stringify({ actualizado: ahora, nuevos: hOk, datos: historial }));
await writeFile("data/senales.json", JSON.stringify({ actualizado: ahora, cambios: [], fallos, avisosCalidad }, null, 1));
console.log(`Series: ${Object.keys(series).length} · automáticas: ${aOk} · analistas: ${anOk} · historial: ${hOk} · fallos: ${fallos.length}`);
fallos.forEach((f) => console.log("FALLO", f));
avisosCalidad.forEach((f) => console.log("REVISAR", f));
