/**
 * Genera los iconos PNG de la PWA a partir de web/public/favicon.svg.
 * Se ejecuta a mano cuando cambia el logo: `node scripts/make-icons.mjs`
 * Necesita Playwright con Chromium (npx playwright install chromium).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

// Sirve tanto Playwright instalado en el proyecto como uno global (NODE_PATH).
const { chromium } = createRequire(import.meta.url)('playwright')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC = path.resolve(__dirname, '..', 'web', 'public')
const OUT = path.join(PUBLIC, 'icons')
const svg = fs.readFileSync(path.join(PUBLIC, 'favicon.svg'), 'utf8')
const BG = '#14110d'

async function render(page, size, { maskable = false } = {}) {
  // En `maskable` el sistema recorta los bordes: el dibujo va más centrado y sin esquinas.
  const inner = maskable ? Math.round(size * 0.72) : size
  const body = maskable
    ? `<div style="width:${size}px;height:${size}px;background:${BG};display:grid;place-items:center">
         <div style="width:${inner}px;height:${inner}px">${svg}</div></div>`
    : `<div style="width:${size}px;height:${size}px">${svg}</div>`
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{width:100%;height:100%;display:block}</style>${body}`,
  )
  return page.screenshot({
    omitBackground: !maskable,
    clip: { x: 0, y: 0, width: size, height: size },
  })
}

const browser = await chromium.launch()
const page = await browser.newPage()
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'icon-192.png'), await render(page, 192))
fs.writeFileSync(path.join(OUT, 'icon-512.png'), await render(page, 512))
// iOS no admite transparencia: el icono de inicio va a sangre, como el maskable.
fs.writeFileSync(
  path.join(OUT, 'apple-touch-icon.png'),
  await render(page, 180, { maskable: true }),
)
fs.writeFileSync(
  path.join(OUT, 'icon-512-maskable.png'),
  await render(page, 512, { maskable: true }),
)
await browser.close()
console.log('Iconos generados en', OUT)
