// Sequoia · las 10 noticias (solo medios en español) de mercados más relevantes (titulares RSS; la app enlaza a la web del medio)
// Relevancia = temas que mueven los mercados + empresas seguidas + cuántos medios cuentan lo mismo + lo reciente que es.
import { readFile, writeFile } from "node:fs/promises";

const UA = { "User-Agent": "Mozilla/5.0 (Sequoia app; +https://github.com/peteiroia/sequoia)" };
const FEEDS = [
  ["Expansión", "https://e00-expansion.uecdn.es/rss/mercados.xml"],
  ["Expansión", "https://e00-expansion.uecdn.es/rss/economia.xml"],
  ["Cinco Días", "https://feeds.elpais.com/mrss-s/pages/ep/site/cincodias.elpais.com/section/mercados/portada"],
  ["Cinco Días", "https://feeds.elpais.com/mrss-s/pages/ep/site/cincodias.elpais.com/portada"],
  ["elEconomista", "https://www.eleconomista.es/rss/rss-mercados.php"],
  ["Europa Press", "https://www.europapress.es/rss/rss.aspx?ch=00194"],
  ["El País Economía", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/economia/portada"],
  ["Google Noticias", "https://news.google.com/rss/search?q=bolsa%20OR%20mercados%20OR%20Wall%20Street%20OR%20IBEX%20when:1d&hl=es&gl=ES&ceid=ES:es"],
];
// temas que mueven los mercados (peso)
const TEMAS = [
  [/\b(fed|reserva federal|powell|bce|lagarde|banco central|tipos de inter[eé]s|interest rates?|rate (cut|hike))\b/i, 6],
  [/\b(inflaci[oó]n|ipc|inflation|cpi|empleo|paro|payrolls|jobs report|pib|gdp|recesi[oó]n|recession)\b/i, 5],
  [/\b(guerra|war|ataque|attack|sanciones|sanctions|aranceles?|tariffs?|crisis|default|quiebra|bankruptcy)\b/i, 6],
  [/\b(desplome|se desploma|hunde|plunge|crash|sell-?off|r[eé]cord|record high|m[aá]ximos|m[ií]nimos)\b/i, 4],
  [/\b(ibex|wall street|s&p ?500|nasdaq|dow jones|bolsas?|stocks?|markets?|mercados?)\b/i, 3],
  [/\b(petr[oó]leo|brent|crudo|oil|opep|opec|oro|gold|bitcoin|d[oó]lar|euro)\b/i, 3],
  [/\b(resultados|beneficio|earnings|profits?|ventas|guidance|opa|fusi[oó]n|merger|acquisition|takeover)\b/i, 3],
  [/\b(nvidia|apple|microsoft|alphabet|google|amazon|meta|tesla|anthropic|openai|spacex|inditex|santander|iberdrola|bbva|telef[oó]nica|repsol)\b/i, 3],
];
const limpia = (x) => (x || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;|&#8217;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#\d+;/g, " ").replace(/\s+/g, " ").trim();
const VACIAS = new Set("para como sobre tras entre desde hasta pero porque cuando donde este esta estos estas tiene tienen sera with from that this will more than over after into their they says said have what about".split(" "));
const palabras = (t) => new Set(t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !VACIAS.has(w)));

const todas = [], fallos = [];
for (const [f, u] of FEEDS) {
  try {
    const r = await fetch(u, { headers: UA }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/(item|entry)>/g)) {
      const it = m[0], g = (tag) => (it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1];
      const t = limpia(g("title"));
      const url = limpia(g("link")) || (it.match(/<link[^>]*href="([^"]+)"/) || [])[1] || limpia(g("guid"));
      const d = Date.parse(limpia(g("pubDate")) || limpia(g("dc:date")) || limpia(g("updated")) || limpia(g("published")));
      let tt = t, ff = f; const src = limpia(g("source"));
      if (src && tt.endsWith(" - " + src)) { tt = tt.slice(0, -(src.length + 3)); ff = src; }
      if (tt && url && /^https?:/.test(url) && tt.length > 20) todas.push({ t: tt, url, f: ff, d: isFinite(d) ? d : null });
    }
  } catch (err) { fallos.push(`${f}: ${err.message}`); }
}
const ahora = Date.now();
const recientes = todas.filter((n) => n.d == null || ahora - n.d < 36 * 3600e3);
// relevancia
for (const n of recientes) {
  let p = 0; for (const [re, w] of TEMAS) if (re.test(n.t)) p += w;
  const pw = palabras(n.t);
  // misma noticia en otros medios
  const eco = new Set(recientes.filter((o) => o !== n && o.f !== n.f && [...palabras(o.t)].filter((w) => pw.has(w)).length >= 3).map((o) => o.f)).size;
  p += eco * 5;
  const horas = n.d ? (ahora - n.d) / 3600e3 : 12;
  n.p = p * Math.exp(-horas / 18) + Math.max(0, 3 - horas / 4);
}
recientes.sort((a, b) => b.p - a.p);
// nombres propios y siglas del titular (OCDE, Lagarde, Nvidia...): dos titulares que comparten uno y algo más son la misma noticia
const propios = (t) => new Set(t.split(/\s+/).slice(1).filter((w) => /^[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ]{3,}/.test(w)).map((w) => [...palabras(w)][0]).filter(Boolean));
const elegidas = [], usadas = [], usadasP = [];
for (const n of recientes) {
  const pw = palabras(n.t), pp = propios(n.t);
  if (usadas.some((u, i) => { const c = [...u].filter((w) => pw.has(w)); return c.length >= 2 && c.some((w) => usadasP[i].has(w) && pp.has(w)); })) continue;
  // sin repetir la misma noticia contada por otro medio (comparten nombres o palabras clave)
  if (usadas.some((u) => { const c = [...u].filter((w) => pw.has(w)); return c.length >= 3 || c.filter((w) => w.length >= 6).length >= 2 || c.length / Math.min(u.size, pw.size) >= 0.25; })) continue;
  if (elegidas.filter((e) => e.f === n.f).length >= 3) continue; // como mucho 3 por medio
  elegidas.push({ t: n.t, url: n.url, f: n.f, d: n.d ? new Date(n.d).toISOString() : null }); usadas.push(pw); usadasP.push(pp);
  if (elegidas.length === 10) break;
}
console.log(`Titulares: ${todas.length} · recientes: ${recientes.length} · elegidos: ${elegidas.length}`);
fallos.forEach((f) => console.log("FALLO", f));
elegidas.forEach((n) => console.log("·", n.f, "|", n.t));
if (elegidas.length) await writeFile("data/noticias.json", JSON.stringify({ actualizado: new Date().toISOString(), items: elegidas, fallos }));
else { console.log("Sin noticias nuevas: se mantienen las anteriores"); try { await readFile("data/noticias.json"); } catch { await writeFile("data/noticias.json", JSON.stringify({ items: [], fallos })); } }
