/**
 * Pasa los guiones del Guionero Ludólogos (el artefacto de Claude) a la app.
 *
 *   node scripts/sync-ludologos.mjs <guiones.json> [index.html del Guionero]
 *
 * - guiones.json: el archivo data/guiones.json del artefacto.
 * - index.html (opcional): de ahí se lee la tabla PUB con los reels que ya
 *   salieron, para marcarlos en la app.
 *
 * Escribe web/public/guiones/ludologos.json, que la app descarga desde
 * «Añadir guion → Guiones de Ludólogos». Después: commit, push y redeploy.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(__dirname, '..', 'web', 'public', 'guiones', 'ludologos.json')

const [jsonPath, htmlPath] = process.argv.slice(2)
if (!jsonPath) {
  console.error('Uso: node scripts/sync-ludologos.mjs <guiones.json> [index.html]')
  process.exit(1)
}

const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))

let pub = {}
if (htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8')
  const m = html.match(/const PUB=(\{[\s\S]*?\});/)
  if (m) pub = JSON.parse(m[1])
  else console.warn('Aviso: no encontré la tabla PUB en', htmlPath)
}

const bool = (v) => v === true || v === 'true' || v === 'True'

const guiones = raw
  .filter((r) => r.estado === 'listo' && r.cuerpo)
  .map((r) => {
    const p = pub[r.id]
    return {
      id: String(r.id),
      num: Number(r.num) || 0,
      titulo: String(r.titulo).trim(),
      tipo: r.tipo === 'promo' ? 'promo' : 'guion',
      cuerpo: String(r.cuerpo).replace(/\r\n?/g, '\n').trim(),
      notas: String(r.notas || '').trim(),
      dur: r.dur || '',
      seg: Number(r.seg) || 0,
      tags: Array.isArray(r.tags) ? r.tags : [],
      alerta: bool(r.alerta) || bool(r.sinVerif),
      ...(p ? { salio: p[0], reel: p[1] } : {}),
    }
  })
  .sort((a, b) => a.num - b.num || a.id.localeCompare(b.id))

const out = {
  fuente: 'Guionero Ludólogos',
  actualizado: new Date().toISOString(),
  guiones,
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(out))
const salieron = guiones.filter((g) => g.salio).length
console.log(
  `${guiones.length} guiones listos (${salieron} ya salieron) → ${path.relative(process.cwd(), OUT)}`,
)
