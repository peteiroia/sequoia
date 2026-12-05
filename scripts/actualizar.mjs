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
const DIVH = {}; // historia de dividendos por símbolo
async function yahoo(sym) {
  const j = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5y&interval=1d&includePrePost=false&events=div`);
  const res = j?.chart?.result?.[0];
  const ts = res?.timestamp || [], cl = res?.indicators?.quote?.[0]?.close || [];
  const off = res?.meta?.gmtoffset || 0, out = [];
  ts.forEach((t, i) => { if (cl[i] != null && isFinite(cl[i])) out.push([dia(t, off), r3(cl[i])]); });
  if (out.length < 5) throw new Error(`Yahoo ${sym}: pocos datos`);
  // dividendos pagados (fecha ex-dividendo e importe por acción)
  const dv = Object.values(res?.events?.dividends || {}).filter((d) => d && d.amount > 0 && d.date)
    .map((d) => [dia(d.date, off), r3(d.amount)]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (dv.length) DIVH[sym] = dv;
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
  hardware: [0.20, 0.05, 0.10, 0.025, 0.35],
  auto: [0.15, 0.03, 0.10, 0.02, 0.35],
  pagos: [0.25, 0.06, 0.09, 0.03, 0.30], // fabricantes y proveedores de automóvil: muy cíclicos y con márgenes bajos
  ciclico: [0.20, 0.04, 0.095, 0.025, 0.30], // vivienda, hoteles, casinos, cruceros // fabricantes de equipos y ensambladores: márgenes bajos y muy cíclicos
};
const SECN = { "Information Technology": "Tecnología", "Communication Services": "Comunicación", "Consumer Discretionary": "Consumo cíclico",
  "Consumer Staples": "Consumo básico", Energy: "Energía", Financials: "Finanzas", "Health Care": "Salud", Industrials: "Industria",
  Materials: "Materiales", "Real Estate": "Inmobiliario (REIT)", Utilities: "Eléctricas y agua" };
function grupo(gs, gi) {
  if (gs === "Information Technology") return /Semiconductor/.test(gi) ? "semi" : /Software/.test(gi) ? "software" : /Hardware|Manufacturing Services|Electronic Components|Communications Equipment/.test(gi) ? "hardware" : "tech";
  if (gs === "Communication Services") return /Telecommunication/.test(gi) ? "telecom" : "media";
  if (gs === "Consumer Discretionary") return /Automo|Auto Parts|Tires/.test(gi) ? "auto" : /Homebuild|Hotels|Casinos|Cruise|Leisure|Restaurants/.test(gi) && !/Restaurants/.test(gi) ? "ciclico" : "retail";
  if (gs === "Consumer Staples") return "staples";
  if (gs === "Energy") return "energy";
  if (gs === "Financials" && /Transaction & Payment/.test(gi)) return "pagos"; // procesadores de pagos: empresas tecnológicas, no prestamistas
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
const dividendos = (await leer("data/dividendos.json", {})).datos || {};
const fundamentales = (await leer("data/fundamentales.json", {})).datos || {};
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
  // dividendos: importe anual, rentabilidad, próxima fecha ex-dividendo y de pago (si no está anunciada, se estima)
  const anotarDiv = (t, sym, q) => {
    const sd = q.summaryDetail || {}, ce = q.calendarEvents || {}, h = DIVH[sym] || [];
    const fx = (v) => (v && v.raw ? new Date(v.raw * 1000).toISOString().slice(0, 10) : null);
    // dividendo anual = lo pagado en los últimos 12 meses (más fiable que el dato de Yahoo para las españolas)
    const pag12 = h.filter(([d]) => d > sumaDias(hoy, -365)), suma12 = pag12.reduce((a, x) => a + x[1], 0);
    const rate = suma12 > 0 ? suma12 : sd.dividendRate?.raw ?? sd.trailingAnnualDividendRate?.raw ?? null;
    const yld = null; // se calcula en la app con el precio del momento
    if (!(rate > 0) && !h.length) return;
    const ult12 = h.filter(([d]) => d >= sumaDias(hoy, -370));
    const frec = ult12.length >= 11 ? 12 : ult12.length >= 3 ? 4 : ult12.length === 2 ? 2 : ult12.length === 1 ? 1 : null;
    const ultimo = h.length ? h[h.length - 1] : null;
    let ex = fx(ce.exDividendDate) || fx(sd.exDividendDate), pago = fx(ce.dividendDate), estimada = false, pagoDe = null;
    // pago pendiente de un dividendo cuya fecha ex ya pasó
    if (pago && pago >= hoy && ultimo && ultimo[0] < hoy && (!ex || ex <= hoy)) pagoDe = ultimo[0];
    if (ultimo && (!ex || ex < ultimo[0])) ex = ultimo[0];
    if (ex && ex < hoy && frec) { // la última ya pasó: la siguiente se estima según su frecuencia
      let d = ex; const paso = Math.round(365 / frec); while (d < hoy) d = sumaDias(d, paso); ex = d; estimada = true;
      if (pago && pago < hoy) pago = null;
      if (pago && !pagoDe) pago = null; // el pago anunciado no es el de la fecha estimada
    }
    if (ex && ex < hoy) ex = null;
    dividendos[t] = { rate: rate ? r3(rate) : null, y: yld ? Math.round(yld * 10000) / 100 : null, ex, pago, pagoDe, estimada, frec,
      ultimo: ultimo ? { f: ultimo[0], i: ultimo[1] } : null, prox: ultimo ? ultimo[1] : rate && frec ? r3(rate / frec) : null, hist: h.slice(-12) };
  };
  const anotarAnalistas = (t, fd) => {
    const m = fd?.targetMeanPrice?.raw;
    if (m > 0) { analistas[t] = { m: r3(m), n: fd?.numberOfAnalystOpinions?.raw || null, hi: fd?.targetHighPrice?.raw ?? null, lo: fd?.targetLowPrice?.raw ?? null }; anOk++; }
  };

  // tipos de cambio para empresas que presentan resultados en otra moneda (p. ej. PDD en yuanes)
  const FXC = {};
  const fxA = async (de, a) => { if (!de || !a || de === a) return 1; const k = de + a; if (FXC[k] != null) return FXC[k];
    try { const s = await yahoo(`${de}${a}=X`); FXC[k] = s[s.length - 1][1]; } catch { FXC[k] = null; } return FXC[k]; };

  // Indicadores fundamentales en profundidad (ROIC frente a WACC, caja libre, múltiplos y deuda)
  const anotarFund = async (t, q, r) => {
    const fd = q.financialData || {}, ks = q.defaultKeyStatistics || {}, sd = q.summaryDetail || {}, pr = q.price || {};
    const v = (o) => (o && isFinite(o.raw) ? o.raw : null);
    const cur = pr.currency || sd.currency || "USD", fin = fd.financialCurrency || cur, k = (await fxA(fin, cur)) ?? null;
    const mc = v(pr.marketCap) ?? v(sd.marketCap), ev = v(ks.enterpriseValue);
    const fcf = v(fd.freeCashflow), ocf = v(fd.operatingCashflow), ebitda = v(fd.ebitda), deuda = v(fd.totalDebt), caja = v(fd.totalCash);
    const ventas = v(fd.totalRevenue), mOp = v(fd.operatingMargins), ni = v(ks.netIncomeToCommon), bv = v(ks.bookValue), sh = v(ks.sharesOutstanding);
    const eb = mOp != null && ventas ? mOp * ventas : null; // beneficio operativo (EBIT)
    const fondos = bv != null && sh ? bv * sh : null;
    const capInv = fondos != null && deuda != null ? fondos + deuda - (caja || 0) : null;
    const roic = eb != null && capInv > 0 ? (eb * 0.79) / capInv : null;
    const E = mc, D = deuda || 0, wacc = E ? (E / (E + D * (k || 1))) * r + ((D * (k || 1)) / (E + D * (k || 1))) * 0.045 * 0.79 : null;
    const x = (a, b) => (a != null && b ? a / b : null), rd = (a, n = 2) => (a == null || !isFinite(a) ? null : Math.round(a * 10 ** n) / 10 ** n);
    fundamentales[t] = {
      per: rd(v(sd.trailingPE) ?? v(ks.trailingPE), 1), perF: rd(v(sd.forwardPE) ?? v(ks.forwardPE), 1), peg: rd(v(ks.pegRatio) ?? v(ks.trailingPegRatio), 2),
      evEbitda: rd(v(ks.enterpriseToEbitda), 1), pfcf: k && fcf > 0 ? rd(x(mc, fcf * k), 1) : null, evfcf: k && fcf > 0 ? rd(x(ev, fcf * k), 1) : null,
      fcfY: k && fcf != null && mc ? rd((fcf * k / mc) * 100, 2) : null, conv: fcf != null && ni > 0 ? rd((fcf / ni) * 100, 0) : null,
      roic: roic != null ? rd(roic * 100, 1) : null, wacc: wacc != null ? rd(wacc * 100, 1) : null,
      deudaEbitda: ebitda > 0 && deuda != null ? rd((deuda - (caja || 0)) / ebitda, 2) : null,
      roe: rd(v(fd.returnOnEquity) != null ? v(fd.returnOnEquity) * 100 : null, 1), margen: rd(v(fd.profitMargins) != null ? v(fd.profitMargins) * 100 : null, 1),
      crec: rd(v(fd.earningsGrowth) != null ? v(fd.earningsGrowth) * 100 : null, 1), crecV: rd(v(fd.revenueGrowth) != null ? v(fd.revenueGrowth) * 100 : null, 1),
      pbv: rd(v(ks.priceToBook), 2), beta: rd(v(sd.beta) ?? v(ks.beta), 2),
    };
  };

  // 2a) valores con valoración propia (IBEX, S&P 100 y no cotizadas)
  for (const e of val.empresas) {
    if (e.mk === "MP") continue;
    try { const j = await getJSON(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(e.y)}?modules=financialData,summaryDetail,calendarEvents,defaultKeyStatistics,price&${C}`, H);
      const q0 = j?.quoteSummary?.result?.[0] || {}; anotarAnalistas(e.t, q0.financialData); anotarDiv(e.t, e.y, q0); await anotarFund(e.t, q0, e.r || 0.09); } catch {}
    try { historia(e.t, e.fv, await beneficios(e.y), val.fecha_valoracion); } catch {}
    await espera(120);
  }

  // 2b) resto del S&P 500: valoración automática con el mismo modelo
  for (const x of sp.empresas) {
    try {
      const j = await getJSON(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(x.t)}?modules=financialData,defaultKeyStatistics,price,summaryDetail,calendarEvents&${C}`, H);
      const q = j?.quoteSummary?.result?.[0] || {};
      const fd = q.financialData || {}, ks = q.defaultKeyStatistics || {}, pr = q.price || {};
      anotarAnalistas(x.t, fd); anotarDiv(x.t, x.t, q); await anotarFund(x.t, q, SEC[grupo(x.gs, x.gi)][2]);
      const s = series[x.t], p = s ? s[s.length - 1][1] : pr.regularMarketPrice?.raw;
      const sh = (pr.marketCap?.raw && p ? pr.marketCap.raw / p : null) || ks.sharesOutstanding?.raw;
      const g0 = grupo(x.gs, x.gi); let [roe, g, r, gt, m] = SEC[g0];
      // moneda de los resultados: la que indique Yahoo o, si falta, la conocida de algunas extranjeras
      const FIN = { PDD: "CNY", BIDU: "CNY", JD: "CNY", ASML: "EUR", CCEP: "EUR" };
      const cur0 = pr.currency || "USD", fin = fd.financialCurrency || FIN[x.t] || cur0, kfx = await fxA(fin, cur0);
      if (kfx == null) throw new Error(`sin cambio ${fin}/${cur0}`);
      const ni = ks.netIncomeToCommon?.raw != null ? ks.netIncomeToCommon.raw * kfx : null, fw = ks.forwardEps?.raw;
      let E = null, base, conf = "automática";
      const SIN_FUND = { MSTR: "Tesorería de bitcoin: su beneficio depende del precio del bitcoin, no del negocio" };
      if (SIN_FUND[x.t]) { E = null; base = SIN_FUND[x.t]; }
      else if (g0 === "reit") { const ocf = (fd.operatingCashflow?.raw ?? 0) * kfx; if (ocf > 0) { E = ocf * 0.75; base = `Caja de las operaciones × 0,75 (${Math.round(ocf / 1e6).toLocaleString("es-ES")} M$)`; } }
      else if (ni > 0 && fw > 0 && sh && ni / (fw * sh) < 0.6) { E = fw * sh * 0.8; base = `80% del beneficio previsto (${Math.round((fw * sh) / 1e6).toLocaleString("es-ES")} M$): el de 12 meses (${Math.round(ni / 1e6).toLocaleString("es-ES")} M$) está rebajado por cargos extraordinarios`; conf = "baja"; }
      else if (ni > 0 && fw > 0 && sh && ni / (fw * sh) > 1.6) { E = fw * sh; base = `Beneficio previsto (${Math.round(E / 1e6).toLocaleString("es-ES")} M$): el de 12 meses (${Math.round(ni / 1e6).toLocaleString("es-ES")} M$) incluye extraordinarios`; conf = "baja"; }
      else if (ni > 0 && fw > 0 && sh && ni / (fw * sh) > 1.2) { E = fw * sh; base = `Beneficio previsto (${Math.round(E / 1e6).toLocaleString("es-ES")} M$): el de 12 meses (${Math.round(ni / 1e6).toLocaleString("es-ES")} M$) incluye extraordinarios`; }
      else if (ni > 0 && fw > 0 && sh) { E = (ni + fw * sh) / 2; base = `Media del beneficio de 12 meses (${Math.round(ni / 1e6).toLocaleString("es-ES")} M$) y del previsto (${Math.round((fw * sh) / 1e6).toLocaleString("es-ES")} M$)`; }
      else if (ni > 0) { E = ni; base = `Beneficio de 12 meses: ${Math.round(ni / 1e6).toLocaleString("es-ES")} M$`; }
      else if (fw > 0 && sh) { E = fw * sh * 0.8; base = `Sin beneficio en 12 meses; 80% del beneficio previsto (${Math.round((fw * sh) / 1e6).toLocaleString("es-ES")} M$)`; conf = "baja"; }
      // calidad del beneficio: si apenas se convierte en caja libre, se recorta (el beneficio contable no es dinero real)
      const fcf0 = fd.freeCashflow?.raw != null ? fd.freeCashflow.raw * kfx : null;
      if (E > 0 && fcf0 != null && g0 !== "reit" && !["bank", "invbank", "fin"].includes(g0)) {
        const conv = fcf0 / E;
        const intensivo = ["utility", "telecom", "energy", "materials"].includes(g0); // invierten mucho por naturaleza
        if (conv < 0) { E *= intensivo ? 0.85 : 0.7; conf = "baja"; base += `. Recortado un ${intensivo ? 15 : 30}%: la caja libre es negativa (${Math.round(fcf0 / 1e6).toLocaleString("es-ES")} M$)`; }
        else if (conv < 0.5 && !intensivo) { E *= Math.max(0.7, 0.5 + conv); conf = "baja"; base += `. Recortado: solo el ${Math.round(conv * 100)}% del beneficio llega a caja`; }
      }
      if (roe != null) { const re = fd.returnOnEquity?.raw; if (re > 0) roe = Math.min(1, Math.max(0.08, re)); if (g >= roe) g = roe * 0.6; }
      // balance y creación de valor: mucha deuda sube el riesgo; si el ROIC no supera al WACC, crecer no añade valor
      const fu0 = fundamentales[x.t] || {};
      if (fu0.deudaEbitda != null && fu0.deudaEbitda > 3 && !["bank", "invbank", "fin", "reit", "utility", "telecom"].includes(g0)) { // eléctricas, telecos y REIT viven con más deuda por naturaleza
        const ex = Math.min(3, fu0.deudaEbitda - 3); r += 0.01 * ex; m = Math.min(0.45, m + 0.05); conf = "baja";
        base += `. Riesgo extra por deuda (${String(fu0.deudaEbitda).replace(".", ",")} veces el EBITDA)`;
      }
      if (fu0.roic != null && fu0.wacc != null && fu0.roic < fu0.wacc + 1 && g > 0.02 && !["bank", "invbank", "fin", "reit", "utility"].includes(g0)) { g = 0.02; base += ". Crecimiento limitado: su rentabilidad no supera su coste de capital"; }
      let fv = null, pes = null, opt = null;
      if (E > 0 && sh) {
        const f = (e_, g_, r_, gt_) => valorar(e_, roe, g_, r_, gt_) / sh;
        fv = f(E, g, r, gt); pes = f(E * 0.95, Math.max(g - 0.015, 0), r + 0.0025, gt); opt = f(E * 1.03, g + 0.01, r - 0.0025, gt);
      }
      // contraste con los analistas: el valor no puede superar en más de un 10% su precio objetivo más alto
      const an0 = analistas[x.t];
      const dE = fu0 && fu0.deudaEbitda != null && !["bank", "invbank", "fin", "reit", "utility", "telecom"].includes(g0) ? fu0.deudaEbitda : 0;
      const kM = dE > 5 ? 1.1 : dE > 3 ? 1.3 : 1.6; // con mucha deuda, el beneficio "ajustado" es menos fiable: no nos alejamos tanto del consenso
      const techo = an0 && an0.hi > 0 ? Math.min(an0.hi * 1.1, an0.m > 0 ? an0.m * kM : Infinity) : Infinity;
      if (fv && an0 && an0.n >= 1 && fv > techo) {
        const k0 = techo / fv; fv *= k0; pes *= k0; opt *= k0; conf = "baja";
        base += `. Limitado por el consenso de ${an0.n} analistas (como mucho su objetivo más alto +10% o su media +${Math.round((kM - 1) * 100)}%)`;
      }
      // y por abajo: si el modelo da menos de la mitad del objetivo más bajo de los analistas, el beneficio actual no recoge su crecimiento
      if (fv && an0 && an0.lo > 0 && an0.n >= 3 && fv < an0.lo * 0.5) {
        const k0 = (an0.lo * 0.5) / fv; fv *= k0; pes *= k0; opt *= k0; conf = "baja";
        base += `. Elevado a la mitad del objetivo más bajo de ${an0.n} analistas: su beneficio actual no refleja su crecimiento`;
      }
      const cur = pr.currency || "USD";
      const e = { t: x.t, y: x.t, n: x.n, mk: "US", cur: cur === "USD" ? "USD" : "USD", sec: SECN[x.gs] || x.gs, sub: x.gi, auto: 1,
        fv: fv && r3(fv), pes: pes && r3(pes), opt: opt && r3(opt), m, buy: fv && r3(fv * (1 - m)), sell: fv && r3(fv * (1 + m)), g, r,
        base: !fv ? (base ? base + ": solo análisis técnico y de analistas" : "Sin beneficios: solo análisis técnico y de analistas") : base + ". Valoración automática con parámetros del sector",
        risk: "Valoración automática: revisar antes de usar", conf: !fv ? "sin valor fundamental" : p && (p / fv > 4 || p / fv < 0.25) ? "baja" : conf, p0: p ?? null };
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
  // MACD (12, 26, 9)
  let macd = null, senal = null;
  if (c.length > 60) { const ema = (n) => { const k = 2 / (n + 1); let e0 = c[0]; return c.map((v) => (e0 = v * k + e0 * (1 - k))); };
    const e12 = ema(12), e26 = ema(26), m = e12.map((v, i) => v - e26[i]); const ks = 2 / 10; let sg = m[0]; const sgl = m.map((v) => (sg = v * ks + sg * (1 - ks)));
    macd = m[m.length - 1]; senal = sgl[sgl.length - 1]; }
  resumen[t] = { macd: macd == null ? null : r3(macd), msen: senal == null ? null : r3(senal), p: c[c.length - 1], p1: c.length > 1 ? c[c.length - 2] : null, f: s[s.length - 1][0], m50: media(c, 50) && r3(media(c, 50)), m200: media(c, 200) && r3(media(c, 200)),
    rsi: rsi && Math.round(rsi * 10) / 10, sig: sig && Math.round(sig * 1e4) / 1e4 };
  await writeFile(`data/s/${t}.json`, JSON.stringify(s));
}

// Control de calidad: un salto de más del 25% en un día (últimas sesiones) se marca para revisar
const avisosCalidad = [];
for (const [t, s] of Object.entries(series)) for (let i = Math.max(1, s.length - 5); i < s.length; i++) {
  const v = s[i][1] / s[i - 1][1] - 1; if (Math.abs(v) > 0.25) avisosCalidad.push(`${t} ${s[i][0]}: ${(v * 100).toFixed(1)}%`);
}

const ahora = new Date().toISOString();
await writeFile("data/resumen.json", JSON.stringify({ actualizado: ahora, eurusd, fx, mercado, datos: resumen }));
await writeFile("data/fundamentales.json", JSON.stringify({ actualizado: new Date().toISOString(), datos: fundamentales }));
await writeFile("data/dividendos.json", JSON.stringify({ actualizado: new Date().toISOString(), datos: dividendos }));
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
