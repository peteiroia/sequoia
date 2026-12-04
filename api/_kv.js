// Sequoia · acceso a Upstash Redis por REST (variables que crea Vercel al conectar Upstash)
const URL_KV = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function kv(...cmd) {
  if (!URL_KV || !TOKEN) throw new Error("Falta conectar Upstash (KV_REST_API_URL / KV_REST_API_TOKEN)");
  const r = await fetch(URL_KV, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
module.exports = { kv };
