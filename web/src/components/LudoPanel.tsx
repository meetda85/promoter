import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../state/useStore'
import {
  importLudoIds,
  listLudo,
  loadLudoPrefs,
  saveLudoPrefs,
  type LudoItem,
  type LudoListing,
  type LudoStatus,
} from '../lib/import/ludologos'
import { ToggleRow } from './ui'

/** De dónde salen los guiones y cómo se traen: aquí mismo o pidiéndoselo al teleprompter. */
export interface LudoSource {
  list: () => Promise<LudoListing>
  bring: (ids: string[]) => Promise<string>
}

/** El teleprompter (o la biblioteca) lo hace con sus propios guiones. */
export const localLudoSource: LudoSource = {
  list: () => listLudo(useStore.getState().scripts),
  bring: (ids) => {
    const s = useStore.getState()
    return importLudoIds(ids, s.scripts, s.upsertScripts)
  },
}

const STATUS: Record<LudoStatus, { label: string; tone: string }> = {
  new: { label: 'Nuevo', tone: 'queue' },
  changed: { label: 'Con cambios', tone: 'rec' },
  edited: { label: 'Editado aquí', tone: 'rec' },
  same: { label: 'Ya lo tienes', tone: 'pub' },
}

type Filter = 'all' | LudoStatus

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const fecha = (iso: string) => {
  const [, m, d] = iso.split('-')
  return `${Number(d)} ${MES[Number(m) - 1] || ''}`
}
const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Escoger qué guiones del Guionero Ludólogos traer, o traerlos todos. */
export function LudoPanel({
  source = localLudoSource,
  onDone,
}: {
  source?: LudoSource
  onDone: () => void
}) {
  const setToast = useStore((s) => s.setToast)
  const [listing, setListing] = useState<LudoListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [showPublished, setShowPublished] = useState(false)
  const [showPromos, setShowPromos] = useState(true)
  const [find, setFind] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [prefs, setPrefs] = useState(loadLudoPrefs)
  const patch = (p: Partial<typeof prefs>) => {
    const next = { ...prefs, ...p }
    setPrefs(next)
    saveLudoPrefs(next)
  }

  const load = () => {
    setError(null)
    setListing(null)
    source
      .list()
      .then((l) => {
        setListing(l)
        // De entrada, marcado lo que falta o cambió (sin lo que ya salió).
        setPicked(
          new Set(
            l.items
              .filter((i) => (i.status === 'new' || i.status === 'changed') && !i.salio)
              .map((i) => i.id),
          ),
        )
      })
      .catch((e: Error) => setError(e.message || 'No se pudo leer la lista'))
  }
  useEffect(load, [source])

  const base = useMemo(
    () =>
      (listing?.items || []).filter(
        (i) => (showPublished || !i.salio) && (showPromos || i.tipo !== 'promo'),
      ),
    [listing, showPublished, showPromos],
  )
  const count = (st: LudoStatus) => base.filter((i) => i.status === st).length
  const visible = useMemo(() => {
    const q = fold(find.trim())
    return base.filter(
      (i) => (filter === 'all' || i.status === filter) && (!q || fold(i.titulo).includes(q)),
    )
  }, [base, filter, find])

  const bring = async (ids: string[]) => {
    if (!ids.length) return
    const edited = listing!.items.filter((i) => ids.includes(i.id) && i.status === 'edited').length
    if (
      edited &&
      !confirm(
        `${edited} de esos guiones los editaste aquí. ¿Reemplazarlos por la versión del Guionero?`,
      )
    )
      return
    setBusy(true)
    try {
      setToast(await source.bring(ids))
      onDone()
    } catch {
      setToast('No se pudieron traer los guiones. ¿Hay Internet?')
    } finally {
      setBusy(false)
    }
  }

  if (error)
    return (
      <div className="card">
        {error}. Revisa la conexión.
        <button className="btn wide" style={{ marginTop: 10 }} onClick={load}>
          Volver a intentar
        </button>
      </div>
    )
  if (!listing)
    return (
      <div className="card row">
        <span className="spinner" />
        <span className="muted">Buscando guiones…</span>
      </div>
    )

  const pendingIds = base
    .filter((i) => i.status === 'new' || i.status === 'changed')
    .map((i) => i.id)
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const pickedList = [...picked]

  return (
    <div className="ludo">
      <div className="muted" style={{ marginBottom: 10 }}>
        {listing.items.length} guiones en el Guionero · actualizado el{' '}
        {new Date(listing.actualizado).toLocaleDateString()} · leído de{' '}
        {listing.origen === 'github' ? 'GitHub' : 'la copia de la app'}
      </div>

      <div className="ludo-quick">
        <button
          className="btn primary"
          disabled={busy || !pendingIds.length}
          onClick={() => void bring(pendingIds)}
        >
          {pendingIds.length
            ? `Traer lo nuevo y lo cambiado (${pendingIds.length})`
            : 'Lo nuevo y lo cambiado ya está'}
        </button>
        <button
          className="btn"
          disabled={busy || !base.length}
          onClick={() => void bring(base.map((i) => i.id))}
        >
          Traer todos ({base.length})
        </button>
      </div>

      <div className="section-title">O escoge cuáles</div>
      <div className="chip-row">
        {(
          [
            ['all', `Todos (${base.length})`],
            ['new', `Nuevos (${count('new')})`],
            ['changed', `Con cambios (${count('changed')})`],
            ['edited', `Editados aquí (${count('edited')})`],
            ['same', `Ya los tengo (${count('same')})`],
          ] as [Filter, string][]
        ).map(([v, l]) => (
          <button
            key={v}
            className="chip"
            data-tone={filter === v ? 'ok' : undefined}
            onClick={() => setFilter(v)}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="chip-row">
        <button
          className="chip"
          data-tone={showPublished ? 'ok' : undefined}
          onClick={() => setShowPublished((v) => !v)}
        >
          {showPublished ? '✓ ' : ''}Incluir los que ya salieron
        </button>
        <button
          className="chip"
          data-tone={showPromos ? 'ok' : undefined}
          onClick={() => setShowPromos((v) => !v)}
        >
          {showPromos ? '✓ ' : ''}Incluir promos
        </button>
      </div>
      <input
        className="input"
        type="search"
        placeholder="Buscar en el Guionero…"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        style={{ marginBottom: 8 }}
      />
      <div className="row" style={{ gap: 8, marginBottom: 8 }}>
        <button
          className="btn grow"
          onClick={() => setPicked((p) => new Set([...p, ...visible.map((i) => i.id)]))}
        >
          Marcar estos ({visible.length})
        </button>
        <button className="btn grow" onClick={() => setPicked(new Set())}>
          Desmarcar todo
        </button>
      </div>

      {visible.length === 0 && <div className="muted">Nada con ese filtro.</div>}
      {visible.map((i: LudoItem) => (
        <button
          key={i.id}
          className="pick-row"
          data-on={picked.has(i.id) || undefined}
          onClick={() => toggle(i.id)}
        >
          <span className="pick-box">{picked.has(i.id) ? '✓' : ''}</span>
          <span className="grow pick-title">
            <b>{i.id}</b> · {i.titulo}
          </span>
          {i.salio && <span className="badge pub">Salió {fecha(i.salio)}</span>}
          <span className={`badge ${STATUS[i.status].tone}`}>{STATUS[i.status].label}</span>
        </button>
      ))}

      <div className="pick-bar">
        <span className="muted">{picked.size} marcados</span>
        <button
          className="btn primary"
          disabled={busy || !picked.size}
          onClick={() => void bring(pickedList)}
        >
          {busy ? <span className="spinner" /> : null} Traer marcados ({picked.size})
        </button>
      </div>

      <div className="section-title">Al abrir la app</div>
      <div className="card">
        <ToggleRow
          label="Traer lo nuevo y lo cambiado al abrir"
          hint="Busca en GitHub cada vez que se abre Ludoprompter."
          checked={prefs.autoSync}
          onChange={(v) => patch({ autoSync: v })}
        />
        <ToggleRow
          label="…incluidos los que ya salieron"
          checked={prefs.includePublished}
          onChange={(v) => patch({ includePublished: v })}
        />
        <ToggleRow
          label="…incluidas las promos"
          checked={prefs.includePromos}
          onChange={(v) => patch({ includePromos: v })}
        />
      </div>
      <div className="muted" style={{ marginTop: 10 }}>
        Al traer un guion que ya tenías se reemplaza por la versión del Guionero; la marca de
        «grabado» se conserva. Las notas de producción entran como «notas» y no salen en el
        teleprompter.
      </div>
    </div>
  )
}
