import type { Script } from '../types'
import { countWords, htmlToText, textToHtml } from '../text'

/** Un guion tal como lo publica scripts/sync-ludologos.mjs. */
export interface LudoScript {
  id: string
  num: number
  titulo: string
  tipo: 'guion' | 'promo'
  cuerpo: string
  notas: string
  dur: string
  seg: number
  tags: string[]
  alerta: boolean
  /** Fecha (AAAA-MM-DD) en que salió el reel, si ya salió. */
  salio?: string
  reel?: string
}

export interface LudoCatalog {
  fuente: string
  actualizado: string
  guiones: LudoScript[]
}

export const LUDO_FOLDER = 'Ludólogos'
export const ludoScriptId = (id: string) => `ludo-${id}`

export async function fetchLudoCatalog(): Promise<LudoCatalog> {
  const res = await fetch('/guiones/ludologos.json', { cache: 'no-cache' })
  if (!res.ok) throw new Error('No se pudo descargar la lista de guiones')
  return (await res.json()) as LudoCatalog
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Guion → HTML del editor. Las notas de producción van como «nota»: se ven al editar, no al leer. */
export function ludoToHtml(g: LudoScript): string {
  let html = textToHtml(g.cuerpo)
  if (g.notas) {
    const notes = g.notas
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean)
      .map((b) => `<p><span data-note="true">${escape(b).replace(/\n/g, '<br />')}</span></p>`)
      .join('')
    html += notes
  }
  return html
}

function ludoTitle(g: LudoScript): string {
  const t = g.titulo.replace(/^PROMO\s*[—-]\s*/i, '')
  const pretty =
    t === t.toUpperCase()
      ? t.toLowerCase().replace(/(^|[\s:(·—-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
      : t
  return `${g.id} · ${g.tipo === 'promo' ? 'Promo: ' : ''}${pretty}`
}

export interface LudoPlan {
  /** Guiones que no existen todavía aquí. */
  fresh: LudoScript[]
  /** Existen, no se tocaron aquí y el texto cambió en el Guionero. */
  changed: LudoScript[]
  /** Existen pero se editaron en esta app: no se sobrescriben. */
  editedHere: LudoScript[]
  same: number
}

export function planLudoImport(
  catalog: LudoScript[],
  existing: Script[],
  opts: { includePublished: boolean; includePromos: boolean },
): LudoPlan {
  const byId = new Map(existing.map((s) => [s.id, s]))
  const plan: LudoPlan = { fresh: [], changed: [], editedHere: [], same: 0 }
  for (const g of catalog) {
    const local = byId.get(ludoScriptId(g.id))
    if (!local) {
      if (g.salio && !opts.includePublished) continue
      if (g.tipo === 'promo' && !opts.includePromos) continue
      plan.fresh.push(g)
      continue
    }
    if (local.sourceRef === hashOf(g)) plan.same++
    else if (local.importedAt && local.updatedAt > local.importedAt + 2000) plan.editedHere.push(g)
    else plan.changed.push(g)
  }
  return plan
}

/** Huella barata del contenido para saber si cambió en el origen. */
function hashOf(g: LudoScript): string {
  const src = g.cuerpo + '\u0000' + g.notas + '\u0000' + g.titulo
  let h = 5381
  for (let i = 0; i < src.length; i++) h = ((h << 5) + h + src.charCodeAt(i)) | 0
  return `ludologos:${g.id}:${(h >>> 0).toString(36)}`
}

export function ludoToScripts(list: LudoScript[], existing: Script[]): Script[] {
  const byId = new Map(existing.map((s) => [s.id, s]))
  const now = Date.now()
  // Para que en la biblioteca salgan en orden de número, el primero arriba.
  return list.map((g, i) => {
    const html = ludoToHtml(g)
    const text = htmlToText(html)
    const prev = byId.get(ludoScriptId(g.id))
    const stamp = now - i
    return {
      id: ludoScriptId(g.id),
      title: ludoTitle(g),
      html,
      text,
      wordCount: countWords(text),
      source: 'ludologos',
      sourceRef: hashOf(g),
      folder: LUDO_FOLDER,
      importedAt: stamp,
      createdAt: prev?.createdAt ?? stamp,
      updatedAt: stamp,
    }
  })
}
