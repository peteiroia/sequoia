// Sequoia · actualización de cotizaciones (la ejecuta GitHub Actions tras el cierre de mercado)
// Descarga los últimos 5 años de cierres diarios de cada valor y calcula las señales (entradas en zona de compra/venta).
import { readFile, writeFile } from "node:fs/promises";

const UA = { "User-Agent": "Mozilla/5.0 (Sequoia app; +https://github.com/peteiroia/sequoia)" };
const val = JSON.parse(await readFile("data/valoraciones.json", "utf8"));
let previo = {};
try { previo = JSON.parse(await readFile("data/precios.json", "utf8")).series || {}; } catch {}

const dia = (ts, tz) => new Date((ts + (tz || 0)) * 1000).toISOString().slice(0, 10);

async function yahoo(sym) {
  const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5y&interval=1d&includePrePost=false`;
  const r = await fetch(u, { headers: UA });
  if (!r.ok) throw new Error(`Yahoo ${sym} HTTP ${r.status}`);
  const j = await r.json();
  const res = j?.chart?.result?.[0];
  const ts = res?.timestamp || [], cl = res?.indicators?.quote?.[0]?.close || [];
  const off = res?.meta?.gmtoffset || 0;
  const out = [];
  ts.forEach((t, i) => { if (cl[i] != null && isFinite(cl[i])) out.push([dia(t, off), Math.round(cl[i] * 1000) / 1000]); });
  if (out.length < 5) throw new Error(`Yahoo ${sym}: pocos datos`);
  return out;
}

async function stooq(sym, mk) {
  // Respaldo: stooq.com (ITX.MC → itx.es, AAPL → aapl.us, BRK-B → brk-b.us)
  const s = mk === "ES" ? sym.replace(/\.MC$/, "").toLowerCase() + ".es" : sym.toLowerCase() + ".us";
  const r = await fetch(`https://stooq.com/q/d/l/?s=${s}&i=d`, { headers: UA });
  if (!r.ok) throw new Error(`stooq ${s} HTTP ${r.status}`);
  const lines = (await r.text()).trim().split("\n").slice(1);
  const desde = new Date(Date.now() - 1830 * 864e5).toISOString().slice(0, 10);
  const out = lines.map((l) => l.split(",")).filter((c) => c[0] >= desde && isFinite(+c[4])).map((c) => [c[0], +c[4]]);
  if (out.length < 5) throw new Error(`stooq ${s}: pocos datos`);
  return out;
}

const series = {};
const fallos = [];
for (const e of val.empresas) {
  try { series[e.t] = await yahoo(e.y); }
  catch (err1) {
    try { series[e.t] = await stooq(e.y, e.mk); }
    catch (err2) { fallos.push(`${e.t}: ${err1.message} / ${err2.message}`); if (previo[e.t]) series[e.t] = previo[e.t]; }
  }
  await new Promise((r) => setTimeout(r, 250));
}
let eurusd = null;
// Divisas para comparar: euro/dólar, oro (de la serie ORO) y bitcoin, con su historia para el gráfico
let previoFx = {};
try { previoFx = JSON.parse(await readFile("data/precios.json", "utf8")).fx || {}; } catch {}
const fxs = {};
for (const [k, sym] of [["EURUSD", "EURUSD=X"]]) {
  try { fxs[k] = await yahoo(sym); } catch (err) { fallos.push(`${k}: ${err.message}`); if (previoFx[k]) fxs[k] = previoFx[k]; }
}
if (fxs.EURUSD) eurusd = fxs.EURUSD[fxs.EURUSD.length - 1][1];

// Precio objetivo medio de los analistas (Yahoo Finance). Si falla, se conserva el último conocido.
let analistas = {};
try { analistas = JSON.parse(await readFile("data/analistas.json", "utf8")).datos || {}; } catch {}
let anOk = 0;
try {
  const r0 = await fetch("https://fc.yahoo.com", { headers: UA, redirect: "manual" });
  const ck = (r0.headers.getSetCookie ? r0.headers.getSetCookie() : [r0.headers.get("set-cookie") || ""]).map((c) => c.split(";")[0]).filter(Boolean).join("; ");
  const crumb = await (await fetch("https://query2.finance.yahoo.com/v1/test/getcrumb", { headers: { ...UA, cookie: ck } })).text();
  if (!crumb || crumb.length > 40 || /</.test(crumb)) throw new Error("sin crumb");
  // Historia del valor fundamental: el valor de la última valoración se escala con el beneficio neto de los últimos
  // 12 meses que se conocía en cada fecha (trimestral hacia atrás; cada semana desde la valoración en adelante).
  let historial = {};
  try { historial = JSON.parse(await readFile("data/historial.json", "utf8")).datos || {}; } catch {}
  const base = val.fecha_valoracion, hoy = new Date().toISOString().slice(0, 10);
  const sumaDias = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const fechas = [];
  for (let y = +hoy.slice(0, 4) - 5; y <= +hoy.slice(0, 4); y++) for (const md of ["03-31", "06-30", "09-30", "12-31"]) { const d = `${y}-${md}`; if (d < base && d >= sumaDias(hoy, -1830)) fechas.push(d); }
  for (let d = base; d <= hoy; d = sumaDias(d, 7)) fechas.push(d);
  if (fechas[fechas.length - 1] !== hoy) fechas.push(hoy);
  let hOk = 0;
  for (const e of val.empresas) {
    if (e.mk === "MP") continue;
    try {
      const p2 = Math.floor(Date.now() / 1000), p1 = p2 - 7 * 365 * 86400;
      const tipos = ["quarterlyNetIncomeCommonStockholders", "annualNetIncomeCommonStockholders", "quarterlyNetIncome", "annualNetIncome"];
      const r = await fetch(`https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(e.y)}?type=${tipos.join(",")}&period1=${p1}&period2=${p2}&crumb=${encodeURIComponent(crumb)}`, { headers: { ...UA, cookie: ck } });
      const res = (await r.json())?.timeseries?.result || [];
      const get = (k) => (res.find((x) => x?.meta?.type?.[0] === k)?.[k] || []).filter((x) => x && x.reportedValue && isFinite(x.reportedValue.raw)).map((x) => [x.asOfDate, x.reportedValue.raw]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
      let q = get(tipos[0]); if (q.length < 4) q = get(tipos[2]);
      let a = get(tipos[1]); if (a.length < 2) a = get(tipos[3]);
      // beneficio de 12 meses conocido en la fecha d (se publica ~45 días después del cierre del periodo)
      const ttm = (d) => {
        const qq = q.filter(([f]) => sumaDias(f, 45) <= d);
        if (qq.length >= 4) { const u = qq.slice(-4); if (Date.parse(u[3][0]) - Date.parse(u[0][0]) < 300 * 864e5) return u.reduce((s, x) => s + x[1], 0); }
        const aa = a.filter(([f]) => sumaDias(f, 60) <= d); return aa.length ? aa[aa.length - 1][1] : null;
      };
      const b0 = ttm(base);
      if (!(b0 > 0)) throw new Error("sin base");
      const pts = [];
      for (const d of fechas) {
        const v = ttm(d); if (v == null) continue;
        const ratio = Math.min(2.5, Math.max(0.15, v / b0));
        const fv = Math.round(e.fv * ratio * 1000) / 1000;
        if (!pts.length || Math.abs(pts[pts.length - 1][1] / fv - 1) > 0.001) pts.push([d, fv]);
      }
      if (pts.length) { historial[e.t] = pts; hOk++; }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  await writeFile("data/historial.json", JSON.stringify({ actualizado: new Date().toISOString(), base, nuevos: hOk, datos: historial }));
  console.log(`Historial del valor: ${hOk} empresas`);

  for (const e of val.empresas) {
    if (e.mk === "MP") continue;
    try {
      const r = await fetch(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(e.y)}?modules=financialData&crumb=${encodeURIComponent(crumb)}`, { headers: { ...UA, cookie: ck } });
      const fd = (await r.json())?.quoteSummary?.result?.[0]?.financialData;
      const m = fd?.targetMeanPrice?.raw, n = fd?.numberOfAnalystOpinions?.raw;
      if (m > 0) { analistas[e.t] = { m: Math.round(m * 1000) / 1000, n: n || null, hi: fd?.targetHighPrice?.raw ?? null, lo: fd?.targetLowPrice?.raw ?? null }; anOk++; }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
} catch (err) { fallos.push(`Analistas: ${err.message}`); }

// Control de calidad: un salto de más del 25% en un día se marca para revisar
const avisosCalidad = [];
for (const [t, s] of Object.entries(series)) {
  for (let i = 1; i < s.length; i++) {
    const v = s[i][1] / s[i - 1][1] - 1;
    if (Math.abs(v) > 0.25 && i > s.length - 6) avisosCalidad.push(`${t} ${s[i][0]}: ${(v * 100).toFixed(1)}%`);
  }
}

// Valor técnico = media de las medias móviles de 50 y 200 sesiones (igual que en la app)
const media = (arr, n) => arr.length >= n ? arr.slice(-n).reduce((a, b) => a + b, 0) / n : null;
const vtec = (c) => { const m50 = media(c, 50), m200 = media(c, 200); return m50 && m200 ? (m50 + m200) / 2 : m50; };
const PESOS = [0, 15, 30, 40, 100]; // Fundamental, Largo, Medio, Corto, Técnico
const cambios = [];
for (const e of val.empresas) {
  const s = series[e.t];
  if (!s || s.length < 2 || e.mk === "MP") continue;
  const c = s.map((x) => x[1]);
  const [fHoy, pHoy] = s[s.length - 1], pAyer = c[c.length - 2];
  const vtHoy = vtec(c), vtAyer = vtec(c.slice(0, -1));
  for (const w of PESOS) {
    const ref = (vt) => { const k = vt ? w / 100 : 0; const v = (1 - k) * e.fv + k * (vt || e.fv); return { v, buy: v * (1 - e.m), sell: v * (1 + e.m) }; };
    const zona = (p, r) => (p < r.buy ? "compra" : p > r.sell ? "venta" : "justo");
    const rHoy = ref(vtHoy), rAyer = ref(vtAyer);
    const zHoy = zona(pHoy, rHoy), zAyer = zona(pAyer, rAyer);
    if (zHoy !== zAyer && zHoy !== "justo") cambios.push({ t: e.t, n: e.n, mk: e.mk, cur: e.cur, w, zona: zHoy, p: pHoy, fecha: fHoy, buy: Math.round(rHoy.buy * 1000) / 1000, sell: Math.round(rHoy.sell * 1000) / 1000 });
  }
}

const ahora = new Date().toISOString();
await writeFile("data/precios.json", JSON.stringify({ actualizado: ahora, eurusd, fx: fxs, series }));
await writeFile("data/analistas.json", JSON.stringify({ actualizado: ahora, nuevos: anOk, datos: analistas }));
await writeFile("data/senales.json", JSON.stringify({ actualizado: ahora, cambios, fallos, avisosCalidad }, null, 1));
console.log(`Series: ${Object.keys(series).length} · cambios: ${cambios.length} · fallos: ${fallos.length}`);
fallos.forEach((f) => console.log("FALLO", f));
avisosCalidad.forEach((f) => console.log("REVISAR", f));
