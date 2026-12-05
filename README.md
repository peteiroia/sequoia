# 🌲 Sequoia

App para el móvil que compara la cotización de las 35 empresas del IBEX 35 y de 17 grandes de EE. UU. con su **valor fundamental** estimado, en **5 escenarios**: Fundamental (100%), Largo plazo (85/15), Medio plazo (70/30), Corto plazo (60/40) y Técnico (100%). Incluye **Mi cartera** (se guarda solo en tu iPhone) con comisiones, custodia y dividendos, y **avisos** cuando un valor que tienes entra en zona de compra o de venta.

> Estimaciones propias con un modelo simplificado. No es asesoramiento financiero.

## Cómo funciona
- `index.html`: la app (una sola página, instalable).
- `data/valoraciones.json`: valor fundamental, escenarios y franjas de cada empresa. Se genera con `scripts/valorar.py`.
- `data/precios.json` y `data/senales.json`: cierres de los últimos 5 años y señales del día. Los genera `scripts/actualizar.mjs`.
- `.github/workflows/actualizar.yml`: cada día laborable tras el cierre de Madrid y de Nueva York descarga los cierres, los guarda y lanza los avisos.
- `api/suscribir.js` y `api/avisos.js`: servidor de avisos (Vercel + Upstash Redis + Web Push). Solo guarda qué valores quieres vigilar, nunca importes.

## Puesta en marcha (Vercel)
1. En Vercel: **Add New → Project** e importa este repositorio.
2. En el proyecto: **Storage → Upstash (Redis) → Connect** (crea `KV_REST_API_URL` y `KV_REST_API_TOKEN`).
3. **Settings → Environment Variables**: `VAPID_PUBLIC`, `VAPID_PRIVATE` y `AVISOS_KEY` (te los da Claude; no los subas al repositorio). Redeploy.
4. En GitHub: **Settings → Secrets and variables → Actions**: secreto `AVISOS_KEY` (el mismo) y variable `SITE_URL` con la dirección de Vercel.

## Instalar en el iPhone
Safari → abre la dirección de Vercel → Compartir → **Añadir a pantalla de inicio**. Ábrela desde el icono y, en Mi cartera, pulsa **Activar avisos** (iOS 16.4 o superior).

## Diseño fijado por el usuario

- **Barra de pestañas inferior:** pegada abajo con la zona segura completa del iPhone (`padding-bottom: env(safe-area-inset-bottom)`). No cambiar su posición.
