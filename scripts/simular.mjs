// Sequoia · Simulación de operaciones a muy corto plazo con dinero ficticio (3.000 €)
// Se ejecuta cada 20 minutos en horario de bolsa (GitHub Actions) con la cotización del momento de Yahoo Finance.
// Solo IBEX 35, S&P 500 y Nasdaq 100. Nada de materias primas.
// Estrategia: mucho peso del análisis fundamental y del corto plazo, algo del resto de escenarios.
// No espera a la zona de "oportunidad" completa: entra cuando el precio está claramente por debajo de su valor
// y el día acompaña (rebote intradía), y sale rápido: objetivo, stop o como mucho 3 sesiones.
import fs from "node:fs";

const F = "data/simulacion.json";
const UA = { "User-Agent": "Mozilla/5.0 (Sequoia app; +https://github.com/peteiroia/sequoia)" };
const CAPITAL = 3000;
const MAXPOS = 4;            // posiciones a la vez: diversificada pero concentrada (objetivo: duplicar el capital)
const MAXHOLD = 20;          // sesiones como mucho si la operación va ganando
const MAXSEC = 1;            // como mucho 1 posición por sector
const MAXMK = 3;             // como mucho 3 posiciones en el mismo mercado (IBEX o EE. UU.)
const MAXSES = 5;            // sesiones como mucho por operación
const IRPF = 0.19;           // tipo del ahorro hasta 6.000 € de ganancia
const TOBIN = 0.002;         // impuesto sobre transacciones financieras (compras de acciones españolas)
const CAMBIO = 0.011657;     // diferencia de cambio euro/dólar de tu banco, en cada conversión
const COMISION = 0;          // sin comisión del bróker (solo impuestos y cambio de divisa)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rd = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;
const es = (x, n = 1) => String(rd(x, n)).replace(".", ",");
const lee = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

async function vivo(sym) {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=5m&includePrePost=false`, { headers: UA });
      if (r.status === 429) { await sleep(1500 * (k + 1)); continue; }
      if (!r.ok) return null;
      const x = (await r.json())?.chart?.result?.[0]; const m = x?.meta;
      if (!m || !(m.regularMarketPrice > 0)) return null;
      const q = x.indicators?.quote?.[0] || {}, c = (q.close || []).filter((v) => v > 0), o = (q.open || []).find((v) => v > 0);
      const reg = m.currentTradingPeriod?.regular, ahora = Date.now() / 1000;
      return {
        p: m.regularMarketPrice, prev: m.chartPreviousClose ?? m.previousClose ?? null, ab: o ?? null,
        p30: c.length > 6 ? c[c.length - 7] : c[0] ?? null, // precio de hace ~30 min
        abierto: !!reg && ahora >= reg.start && ahora < reg.end && ahora - (m.regularMarketTime || 0) < 1800,
        min: reg ? (ahora - reg.start) / 60 : 0, resta: reg ? (reg.end - ahora) / 60 : 0,
      };
    } catch { await sleep(800); }
  }
  return null;
}
async function lote(syms, n = 8) {
  const out = {}; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < syms.length) { const s = syms[i++]; out[s] = await vivo(s); await sleep(120); } }));
  return out;
}
// sesiones hábiles entre dos fechas (lunes a viernes)
function sesiones(a, b) { let n = 0; const d = new Date(a + "T12:00:00Z"), z = new Date(b + "T12:00:00Z");
  while (d < z) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w && w < 6) n++; } return n; }
const hoyMad = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());

// ---------- datos de la app ----------
const V = lee("data/valoraciones.json", { empresas: [] }).empresas, A = lee("data/auto.json", { empresas: [] }).empresas;
const RES = lee("data/resumen.json", { datos: {} }), R = RES.datos, AN = lee("data/analistas.json", { datos: {} }).datos;
const FU = (() => { const f = lee("data/fundamentales.json", {}); return f.datos || f; })();
const DV = lee("data/dividendos.json", { datos: {} }).datos;
const IX = lee("data/indices.json", { SP: [], NDX: [] }), enIx = new Set([...IX.SP, ...IX.NDX]);
const ya = new Set(V.map((e) => e.t));
const UNI = V.concat(A.filter((e) => !ya.has(e.t))).filter((e) => (e.mk === "ES" || (e.mk === "US" && enIx.has(e.t))) && e.y && e.fv > 0);
const idx = Object.fromEntries(UNI.map((e) => [e.t, e]));

// Valores de referencia de los 6 escenarios (igual que en la app)
function refs(e) {
  const r = R[e.t] || {}, vt = r.m50 && r.m200 ? (r.m50 + r.m200) / 2 : null, f = e.fv, mix = (w) => (vt ? (1 - w) * f + w * vt : f);
  return { F: f, L: mix(0.15), M: mix(0.3), C: mix(0.4), T: vt, A: AN[e.t]?.m || null };
}
// Objetivo combinado: 40% fundamental, 40% corto plazo, 20% el resto (largo, medio, técnico y analistas)
function objetivo(e) {
  const x = refs(e), resto = [x.L, x.M, x.T, x.A].filter((v) => v > 0);
  return 0.4 * x.F + 0.4 * x.C + 0.2 * (resto.length ? resto.reduce((a, b) => a + b, 0) / resto.length : x.F);
}
const zonas = (e, p) => Object.fromEntries(Object.entries(refs(e)).map(([k, v]) => [k, !v ? null : p < v * (1 - e.m) ? "compra" : p > v * (1 + e.m) ? "venta" : "mantener"]));
// objetivo y stop según lo que se mueve el valor en un día normal
function niveles(e) {
  const sig = R[e.t]?.sig || 0.15, dia = sig / Math.sqrt(126);
  // margen más amplio: objetivo en torno al 10% y stop en torno al 4% (según lo que se mueva el valor)
  let tp = Math.min(0.12, Math.max(0.08, 5 * dia)), sl = Math.min(0.05, Math.max(0.035, 2.5 * dia));
  if (e.mk === "US") tp += 2 * CAMBIO; // el cambio de divisa se come ~2,3% ida y vuelta
  tp += (2 * COMISION) / (CAPITAL / MAXPOS); // y las dos comisiones de 1 €
  return { tp, sl };
}

// ---------- estado ----------
const hoy = hoyMad();
let S = lee(F, null);
if (!S) S = { inicio: hoy, capital: CAPITAL, caja: CAPITAL, pos: [], ops: [], evol: [{ f: hoy, v: CAPITAL }],
  reglas: { maxhold: MAXHOLD, objetivo: 2, maxsec: MAXSEC, maxmk: MAXMK, maxpos: MAXPOS, maxses: MAXSES, irpf: IRPF, tobin: TOBIN, cambio: CAMBIO, comision: COMISION } };
Object.assign(S.reglas, { maxpos: MAXPOS, maxhold: MAXHOLD, maxses: MAXSES, objetivo: 2, comision: COMISION });
const opsAntes = S.ops.length;

const ref = await lote(["^IBEX", "^GSPC", "EURUSD=X"]);
const abierto = { ES: !!ref["^IBEX"]?.abierto, US: !!ref["^GSPC"]?.abierto };
const fx = ref["EURUSD=X"]?.p || RES.eurusd || RES.fx?.EURUSD || 1.08;
console.log("Abierto:", abierto, "EURUSD", fx);
if (!abierto.ES && !abierto.US) {
  const h = +new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hour12: false }).format(new Date());
  const w = new Date().getUTCDay(), fin = w === 0 || w === 6 || h >= 22;
  console.log("Bolsas cerradas:", fin ? "fin de la jornada" : "esperando apertura"); process.exit(fin ? 3 : 0);
}

const aEur = (v, cur, rate = fx) => (cur === "USD" ? v / rate : v);
let realizado = S.ops.filter((o) => o.tipo === "venta").reduce((a, o) => a + o.res, 0);
const nid = () => (S.ops.reduce((a, o) => Math.max(a, o.id || 0), 0) + 1);

// ---------- 0) dividendos: si tenemos la acción en su fecha ex-dividendo (confirmada), se cobra ----------
for (const x of S.pos) {
  const d = DV[x.t]; if (!d || d.estimada || d.ex !== hoy || !(d.prox > 0) || x.dia >= hoy || (x.divs || []).includes(d.ex)) continue;
  const bruto = aEur(x.acc * d.prox, x.cur) * (x.cur === "USD" ? 1 - CAMBIO : 1), ret = bruto * IRPF, neto = bruto - ret;
  S.caja += neto; (x.divs = x.divs || []).push(d.ex);
  S.ops.push({ id: nid(), f: new Date().toISOString(), tipo: "dividendo", t: x.t, n: x.n, mk: x.mk, cur: x.cur, acc: x.acc, p: d.prox, fx: rd(fx, 4),
    importe: rd(neto), costes: 0, retencion: rd(ret), motivo: `Dividendo de ${String(d.prox).replace(".", ",")} ${x.cur === "USD" ? "$" : "€"} por acción (retención del 19%: ${String(rd(ret)).replace(".", ",")} €)` });
  console.log("DIVIDENDO", x.t, rd(neto));
}

// ---------- niveles nuevos (objetivo ~10%, stop ~4%) también para las posiciones ya abiertas ----------
for (const x of S.pos) {
  if (x.v2 || !idx[x.t]) continue;
  const { tp, sl } = niveles(idx[x.t]);
  Object.assign(x, { tp: rd(tp, 4), sl: rd(sl, 4), obj: rd(x.pe * (1 + tp), 4), stop: rd(x.pe * (1 - sl), 4), v2: 1 });
  const o = S.ops.find((y) => y.id === x.id); if (o) { o.obj = x.obj; o.stop = x.stop; if (o.det) { o.det.tp = x.tp; o.det.sl = x.sl; } }
  console.log("Niveles nuevos", x.t, x.obj, x.stop);
}

// ---------- 1) ventas ----------
const vivos = await lote(S.pos.map((x) => x.y));
for (const x of [...S.pos]) {
  if (!abierto[x.mk]) continue;
  const q = vivos[x.y]; if (!q || !q.abierto) continue;
  const p = q.p, e = idx[x.t], g = p / x.pe - 1, ses = sesiones(x.dia, hoy);
  x.pu = p; x.fu = new Date().toISOString();
  // Modo agresivo: corta las pérdidas rápido y deja correr las ganancias con un stop que sube con el precio
  x.pmax = Math.max(x.pmax || x.pe, p);
  const be = (x.mk === "US" ? 2 * CAMBIO : TOBIN) + (2 * COMISION) / Math.max(1, x.coste) + 0.002; // punto de equilibrio con costes
  if (!x.trail && (g >= x.tp || (e && p >= refs(e).C && g > be))) x.trail = 1; // objetivo cumplido: a partir de aquí, stop dinámico
  const stopT = x.trail ? Math.max(x.pe * (1 + be), x.pmax * (1 - Math.max(0.012, x.sl * 0.7))) : null;
  const ventaF = e && p > e.fv * (1 + e.m); // ya cotiza por encima de su zona de venta fundamental
  let motivo = null;
  if (g <= -x.sl) motivo = `Stop de pérdidas (−${es(x.sl * 100)}%)`;
  else if (x.trail && p <= stopT) motivo = `Recoge beneficios: retrocede desde su máximo (+${es((x.pmax / x.pe - 1) * 100)}%)`;
  else if (ventaF && g > be) motivo = "Ya está en zona de venta por fundamentales";
  // por tiempo solo se vende con ganancias: si está plana o en pérdidas se espera (el stop de pérdidas sigue protegiendo)
  else if (ses >= MAXHOLD && g > be) motivo = `${MAXHOLD} sesiones en cartera con ganancias: se recogen`;
  if (!motivo) continue;
  const bruto = x.acc * p, entra = aEur(bruto, x.cur) * (x.cur === "USD" ? 1 - CAMBIO : 1) - COMISION;
  const costes = (x.cur === "USD" ? aEur(bruto, x.cur) * CAMBIO : 0) + COMISION;
  const res = entra - x.coste;
  const antes = IRPF * Math.max(0, realizado); realizado += res; const irpf = IRPF * Math.max(0, realizado) - antes;
  S.caja += entra;
  S.ops.push({ id: nid(), f: new Date().toISOString(), tipo: "venta", t: x.t, n: x.n, mk: x.mk, cur: x.cur, acc: x.acc, p: rd(p, 4), fx: rd(fx, 4),
    importe: rd(entra), costes: rd(costes), res: rd(res), pct: rd((res / x.coste) * 100), irpf: rd(irpf), ses, motivo, compra: x.id, zonas: x.zonas,
    det: { pe: x.pe, pmax: x.pmax || x.pe, trail: !!x.trail, stopT: stopT && rd(stopT, 4), be: rd(be, 4), tp: x.tp, sl: x.sl, coste: x.coste, fv: e ? rd(e.fv, 4) : null, C: e ? rd(refs(e).C, 4) : null, realizado: rd(realizado) } });
  S.pos = S.pos.filter((y) => y !== x);
  console.log("VENTA", x.t, motivo, rd(res));
}

// ---------- 2) compras ----------
const vendidosHoy = new Set(S.ops.filter((o) => o.tipo === "venta" && o.f.slice(0, 10) >= hoy).map((o) => o.t));
// Aprendizaje de las primeras semanas: comprar "barato" mientras todo el mercado cae acaba en el stop.
// 1) Filtro de mercado: no se compra en un mercado en tendencia bajista o en un día de caída fuerte.
const MER = RES.mercado || {}, IXM = { ES: MER.ibex, US: MER.sp }, IXV = { ES: ref["^IBEX"], US: ref["^GSPC"] };
const regimen = {};
for (const mk of ["ES", "US"]) {
  const m = IXM[mk] || {}, v = IXV[mk], hoyIx = v && v.prev ? v.p / v.prev - 1 : 0, vix = MER.vix || {};
  const bajista = (m.p && m.m200 && m.p < m.m200 && (m.d5 ?? 0) < -2) || (vix.p > 25 && (vix.d5 ?? 0) > 10);
  regimen[mk] = bajista ? "bajista" : hoyIx < -0.01 ? "caida" : "ok";
}
console.log("Régimen de mercado:", regimen);
// 2) No volver a un valor que salió con pérdidas en las últimas 10 sesiones
const perdedores = new Set(S.ops.filter((o) => o.tipo === "venta" && o.res < 0 && sesiones(o.f.slice(0, 10), hoy) < 10).map((o) => o.t));
// 3) Tras 3 pérdidas seguidas, solo señales fuertes (oportunidad en al menos 2 escenarios)
const ult = S.ops.filter((o) => o.tipo === "venta").slice(-3), racha = ult.length === 3 && ult.every((o) => o.res < 0);
const serieDe = (t) => lee(`data/s/${t}.json`, []);
const huecos = MAXPOS - S.pos.length;
if (huecos > 0) {
  // preselección con el cierre anterior: fiables, por debajo de su valor y sin sobrecompra
  // Potencial enorme o fiabilidad baja solo valen si un consenso amplio de analistas (20 o más) también ve más de un +40%
  const avalado = (e, p) => { const a = AN[e.t]; return !!(a && a.n >= 20 && a.m >= p * 1.4); };
  const pre = UNI.filter((e) => abierto[e.mk] && regimen[e.mk] === "ok" && (e.conf !== "baja" || avalado(e, R[e.t]?.p || Infinity)) && !S.pos.some((x) => x.t === e.t) && !vendidosHoy.has(e.t) && !perdedores.has(e.t)).map((e) => {
    const r = R[e.t]; if (!r || !r.p || r.rsi == null) return null;
    const o = objetivo(e), up = o / r.p - 1;
    if (up < 0.07 || (e.fv / r.p > 1.8 && !(avalado(e, r.p) && e.fv / r.p <= 2.5)) || r.rsi > 68 || r.rsi < 22) return null; // >80% de potencial: dato poco fiable salvo aval de analistas
    return { e, up };
  }).filter(Boolean).sort((a, b) => b.up - a.up).slice(0, 60);
  const q = await lote(pre.map((x) => x.e.y));
  const cand = [];
  for (const { e } of pre) {
    const v = q[e.y]; if (!v || !v.abierto || v.min < 15 || v.resta < 15) continue; // ni los primeros ni los últimos 15 minutos
    const p = v.p, r = R[e.t], x = refs(e), o = objetivo(e), up = o / p - 1, { tp, sl } = niveles(e);
    const dia = v.prev ? p / v.prev - 1 : 0;
    // valor: por debajo de su valor fundamental y de su valor a corto plazo (sin exigir la zona de oportunidad completa)
    if (!(p < x.F * 0.95 && p < x.C * 0.99)) continue;
    // margen suficiente: el objetivo combinado deja al menos dos veces el objetivo de la operación
    if (up < Math.max(0.08, tp)) continue; // el objetivo combinado tiene que cubrir al menos el objetivo de la operación
    // momento: no comprar en caída libre; que esté rebotando en el día
    // 4) Confirmación de giro: el valor sube en el día y está por encima de su media de 5 sesiones
    if (dia < 0 || dia > 0.04) continue;
    const ss = serieDe(e.t).slice(-5).map((x) => x[1]); const m5 = ss.length === 5 ? ss.reduce((a, b) => a + b, 0) / 5 : null;
    if (m5 && p < m5) continue;
    if (!(v.p30 && p >= v.p30 * 0.997) || !(v.ab && p >= v.ab * 0.99)) continue;
    // que los analistas también vean recorrido (si hay al menos 3), para no fiarse de una valoración aislada
    const an = AN[e.t]; if (an && an.n >= 3 && an.m > 0 && an.m < p * 1.03) continue;
    const macdOK = r.macd != null && r.msen != null ? r.macd - r.msen > -Math.abs(r.msen) * 0.15 : true;
    if (!macdOK) continue;
    const z = zonas(e, p), nOp = Object.values(z).filter((s) => s === "compra").length;
    if (racha && nOp < 2) continue;
    const dv = DV[e.t], exD = dv && !dv.estimada && dv.ex > hoy ? sesiones(hoy, dv.ex) : null;
    const bonoDiv = exD != null && exD >= 1 && exD <= 5 && dv.prox > 0 ? aEur(dv.prox, e.cur) / aEur(p, e.cur) : 0; // dividendo confirmado en los próximos días: ingreso extra
    const score = bonoDiv + Math.min(up, 0.4) + 0.01 * nOp + (r.rsi < 40 ? 0.01 : 0) - (e.mk === "US" ? 2 * CAMBIO : 0);
    const fu = FU[e.t] || {};
    const det = { fv: rd(x.F, 4), C: rd(x.C, 4), obj: rd(o, 4), up: rd(up, 4), base: e.base || "", conf: e.conf, sec: e.sec, risk: e.risk || "",
      an: an && an.n ? { m: an.m, n: an.n, hi: an.hi, lo: an.lo } : null, rsi: r.rsi, macd: r.macd, msen: r.msen, dia: rd(dia, 4), p30: v.p30, ab: v.ab,
      fu: { per: fu.per, perF: fu.perF, roe: fu.roe, roic: fu.roic, wacc: fu.wacc, pbv: fu.pbv, deuda: fu.deudaEbitda, peg: fu.peg },
      m5: m5 && rd(m5, 4), media: e.conf === "baja" || e.fv / p > 1.8, regimen: regimen[e.mk], racha,
      div: dv && dv.prox > 0 ? { ex: dv.ex, i: dv.prox, est: !!dv.estimada } : null, bonoDiv: rd(bonoDiv, 4), tp, sl };
    cand.push({ e, p, up, tp, sl, z, nOp, score, rsi: r.rsi, dia, det });
  }
  cand.sort((a, b) => b.score - a.score);
  let n = 0;
  for (const c of cand) {
    if (S.pos.length >= MAXPOS || n >= 3) break;
    // diversificación: sectores distintos y sin cargar demasiado un mismo mercado
    if (S.pos.filter((x) => (idx[x.t]?.sec || x.sec) === c.e.sec).length >= MAXSEC) continue;
    if (S.pos.filter((x) => x.mk === c.e.mk).length >= MAXMK) continue;
    const pat0 = S.caja + S.pos.reduce((a, x) => a + aEur(x.acc * (x.pu || x.pe), x.cur), 0);
    const arriesgada = c.e.conf === "baja" || c.e.fv / c.p > 1.8; // con más incertidumbre, media posición
    const libres = MAXPOS - S.pos.length, pres = Math.min(S.caja, S.caja / libres, pat0 / MAXPOS * 1.1) * (arriesgada ? 0.5 : 1);
    const unidad = aEur(c.p, c.e.cur) * (c.e.cur === "USD" ? 1 + CAMBIO : 1 + TOBIN);
    const acc = Math.floor((pres - COMISION) / unidad); if (acc < 1 || acc * unidad < 200) continue;
    const bruto = acc * c.p, base = aEur(bruto, c.e.cur);
    const costes = (c.e.cur === "USD" ? base * CAMBIO : base * TOBIN) + COMISION, coste = base + costes;
    if (coste > S.caja + 0.01) continue;
    S.caja -= coste;
    const id = nid(), zs = Object.entries(c.z).filter(([, s]) => s === "compra").map(([k]) => k);
    const motivo = `${es(c.up * 100)}% por debajo de su objetivo combinado · ${zs.length ? "oportunidad en " + zs.length + " de 6 escenarios" : "bajo su valor teórico, sin llegar a la zona de oportunidad"} · RSI ${Math.round(c.rsi)} · rebotando en el día`;
    S.ops.push({ id, f: new Date().toISOString(), tipo: "compra", t: c.e.t, n: c.e.n, mk: c.e.mk, cur: c.e.cur, acc, p: rd(c.p, 4), fx: rd(fx, 4),
      importe: rd(coste), costes: rd(costes), motivo, zonas: zs, det: { ...c.det, cartera: S.pos.map((y) => y.n + (y.sec ? " (" + y.sec + ")" : "")) }, obj: rd(c.p * (1 + c.tp), 4), stop: rd(c.p * (1 - c.sl), 4) });
    S.pos.push({ v2: 1, id, t: c.e.t, y: c.e.y, n: c.e.n, sec: c.e.sec, mk: c.e.mk, cur: c.e.cur, acc, pe: c.p, fx, coste: rd(coste), dia: hoy, f: new Date().toISOString(),
      tp: rd(c.tp, 4), sl: rd(c.sl, 4), obj: rd(c.p * (1 + c.tp), 4), stop: rd(c.p * (1 - c.sl), 4), zonas: zs, motivo, pu: c.p });
    n++; console.log("COMPRA", c.e.t, acc, c.p, motivo);
  }
}

// ---------- 3) patrimonio ----------
const valPos = S.pos.reduce((a, x) => a + aEur(x.acc * (x.pu || x.pe), x.cur), 0);
const pat = rd(S.caja + valPos);
const ev = S.evol[S.evol.length - 1];
if (ev && ev.f === hoy) ev.v = pat; else S.evol.push({ f: hoy, v: pat });
S.caja = rd(S.caja); S.fx = rd(fx, 4); S.act = new Date().toISOString();
// solo se guarda si hubo operaciones o una vez por hora (para no desplegar la web cada 20 minutos)
const ultimo = lee(F, {}).act; // guarda si hubo operaciones o si hace más de 55 minutos del último guardado
if (S.ops.length !== opsAntes || !ultimo || Date.now() - Date.parse(ultimo) > 55 * 60000 || process.env.FORZAR) {
  fs.writeFileSync(F, JSON.stringify(S, null, 1));
  console.log("Guardado. Patrimonio", pat, "caja", S.caja, "posiciones", S.pos.map((x) => x.t).join(","));
} else console.log("Sin cambios que guardar. Patrimonio", pat);
