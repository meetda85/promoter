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

/**
 * La lista se lee directamente de GitHub (rama principal del repositorio):
 * basta con subir el JSON para que los teléfonos lo vean, sin redesplegar.
 * La copia que va dentro de la app sirve de respaldo sin Internet.
 */
export const LUDO_GITHUB_URL =
  'https://raw.githubusercontent.com/meetda85/promoter/HEAD/web/public/guiones/ludologos.json'

async function getJson(url: string, timeoutMs: number): Promise<LudoCatalog | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { cache: 'no-cache', signal: ctrl.signal })
    if (!res.ok) return null
    const data = (await res.json()) as LudoCatalog
    return Array.isArray(data?.guiones) ? data : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchLudoCatalog(): Promise<LudoCatalog & { origen: 'github' | 'app' }> {
  const [remote, local] = await Promise.all([
    getJson(LUDO_GITHUB_URL, 8000),
    getJson('/guiones/ludologos.json', 8000),
  ])
  // Gana la más reciente: GitHub suele ir por delante del último despliegue.
  if (remote && (!local || remote.actualizado >= local.actualizado))
    return { ...remote, origen: 'github' }
  if (local) return { ...local, origen: 'app' }
  throw new Error('No se pudo descargar la lista de guiones')
}

/* Preferencias de la importación, compartidas con la sincronización automática. */
const PREFS_KEY = 'ludoprompter.ludoPrefs'
export interface LudoPrefs {
  includePublished: boolean
  includePromos: boolean
  autoSync: boolean
}
export function loadLudoPrefs(): LudoPrefs {
  const base: LudoPrefs = { includePublished: false, includePromos: false, autoSync: true }
  try {
    return {
      ...base,
      ...(JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as Partial<LudoPrefs>),
    }
  } catch {
    return base
  }
}
export function saveLudoPrefs(p: LudoPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  } catch {
    /* ventana privada */
  }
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
  /** Guiones de aquí a los que sólo hay que poner al día la fecha de publicación. */
  published: Script[]
}

export function planLudoImport(
  catalog: LudoScript[],
  existing: Script[],
  opts: { includePublished: boolean; includePromos: boolean },
): LudoPlan {
  const byId = new Map(existing.map((s) => [s.id, s]))
  const plan: LudoPlan = { fresh: [], changed: [], editedHere: [], same: 0, published: [] }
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
    else {
      plan.changed.push(g)
      continue
    }
    if ((local.publishedOn || undefined) !== (g.salio || undefined))
      plan.published.push({ ...local, publishedOn: g.salio })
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
      recordedAt: prev?.recordedAt,
      publishedOn: g.salio,
      createdAt: prev?.createdAt ?? stamp,
      updatedAt: stamp,
    }
  })
}

/**
 * Al abrir la app: trae lo nuevo y lo cambiado del Guionero sin preguntar,
 * respetando lo editado aquí. Sólo si ya se importó alguna vez (no llena la
 * biblioteca de alguien que no lo pidió).
 */
export async function autoSyncLudo(
  existing: Script[],
  upsert: (list: Script[]) => Promise<void>,
): Promise<{ fresh: number; changed: number; published: number } | null> {
  const prefs = loadLudoPrefs()
  if (!prefs.autoSync) return null
  if (!existing.some((s) => s.source === 'ludologos')) return null
  const catalog = await fetchLudoCatalog()
  const plan = planLudoImport(catalog.guiones, existing, prefs)
  const list = [...plan.fresh, ...plan.changed]
  const scripts = ludoToScripts(list, existing)
  // Lo nuevo y lo cambiado sube arriba de la biblioteca, como al importarlo a mano.
  await upsert([...scripts, ...plan.published])
  return {
    fresh: plan.fresh.length,
    changed: plan.changed.length,
    published: plan.published.length,
  }
}

/**
 * Importación completa con las preferencias guardadas (la que lanza el botón
 * «Traer» del panel y también el mando a distancia). Devuelve un resumen.
 */
export async function importLudo(
  existing: Script[],
  upsert: (list: Script[]) => Promise<void>,
): Promise<string> {
  const prefs = loadLudoPrefs()
  const catalog = await fetchLudoCatalog()
  const plan = planLudoImport(catalog.guiones, existing, prefs)
  const list = [...plan.fresh, ...plan.changed]
  await upsert([...ludoToScripts(list, existing), ...plan.published])
  if (!list.length && !plan.published.length) return 'Guiones de Ludólogos: ya estaba todo al día'
  const parts = [
    plan.fresh.length && `${plan.fresh.length} nuevos`,
    plan.changed.length && `${plan.changed.length} actualizados`,
    plan.published.length && `${plan.published.length} marcados como publicados`,
  ].filter(Boolean)
  return `Guiones de Ludólogos: ${parts.join(' · ')}`
}

/* ------------------------------------------------- selección a mano */

export type LudoStatus = 'new' | 'changed' | 'same' | 'edited'

/** Un guion del Guionero con su situación respecto a esta app. */
export interface LudoItem {
  id: string
  titulo: string
  tipo: 'guion' | 'promo'
  dur: string
  salio?: string
  status: LudoStatus
}

export interface LudoListing {
  actualizado: string
  origen: 'github' | 'app'
  items: LudoItem[]
}

export async function listLudo(existing: Script[]): Promise<LudoListing> {
  const catalog = await fetchLudoCatalog()
  const byId = new Map(existing.map((s) => [s.id, s]))
  const items = catalog.guiones.map((g): LudoItem => {
    const local = byId.get(ludoScriptId(g.id))
    const status: LudoStatus = !local
      ? 'new'
      : local.sourceRef === hashOf(g)
        ? 'same'
        : local.importedAt && local.updatedAt > local.importedAt + 2000
          ? 'edited'
          : 'changed'
    return { id: g.id, titulo: g.titulo, tipo: g.tipo, dur: g.dur, salio: g.salio, status }
  })
  return { actualizado: catalog.actualizado, origen: catalog.origen, items }
}

/**
 * Trae exactamente los guiones indicados: los crea si faltan y los
 * reemplaza por la versión del Guionero si ya estaban (también los editados
 * aquí: quien los escoge a mano sabe lo que hace). La marca de grabado se
 * conserva.
 */
export async function importLudoIds(
  ids: string[],
  existing: Script[],
  upsert: (list: Script[]) => Promise<void>,
): Promise<string> {
  const catalog = await fetchLudoCatalog()
  const wanted = new Set(ids)
  const list = catalog.guiones.filter((g) => wanted.has(g.id))
  const before = new Set(existing.map((s) => s.id))
  await upsert(ludoToScripts(list, existing))
  const fresh = list.filter((g) => !before.has(ludoScriptId(g.id))).length
  const updated = list.length - fresh
  if (!list.length) return 'No había nada que traer'
  return `Guiones de Ludólogos: ${[
    fresh && `${fresh} nuevo${fresh > 1 ? 's' : ''}`,
    updated && `${updated} actualizado${updated > 1 ? 's' : ''}`,
  ]
    .filter(Boolean)
    .join(' · ')}`
}
