import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../state/useStore'
import {
  fetchLudoCatalog,
  loadLudoPrefs,
  ludoToScripts,
  planLudoImport,
  saveLudoPrefs,
  type LudoCatalog,
} from '../lib/import/ludologos'
import { ToggleRow } from './ui'

/** Trae los guiones del Guionero Ludólogos y los mantiene al día. */
export function LudoPanel({ onDone }: { onDone: () => void }) {
  const scripts = useStore((s) => s.scripts)
  const upsertScripts = useStore((s) => s.upsertScripts)
  const setToast = useStore((s) => s.setToast)

  const [catalog, setCatalog] = useState<(LudoCatalog & { origen: string }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [prefs, setPrefs] = useState(loadLudoPrefs)
  const { includePublished, includePromos } = prefs
  const patch = (p: Partial<typeof prefs>) => {
    const next = { ...prefs, ...p }
    setPrefs(next)
    saveLudoPrefs(next)
  }

  useEffect(() => {
    fetchLudoCatalog()
      .then(setCatalog)
      .catch((e: Error) => setError(e.message))
  }, [])

  const plan = useMemo(
    () =>
      catalog
        ? planLudoImport(catalog.guiones, scripts, { includePublished, includePromos })
        : null,
    [catalog, scripts, includePublished, includePromos],
  )

  const run = async (overwriteEdited: boolean) => {
    if (!plan) return
    setBusy(true)
    try {
      const list = [...plan.fresh, ...plan.changed, ...(overwriteEdited ? plan.editedHere : [])]
      await upsertScripts([...ludoToScripts(list, scripts), ...plan.published])
      setToast(
        list.length
          ? `${plan.fresh.length} nuevos · ${list.length - plan.fresh.length} actualizados`
          : 'Ya estaba todo al día',
      )
      onDone()
    } finally {
      setBusy(false)
    }
  }

  if (error) return <div className="card">{error}. Revisa la conexión y vuelve a intentarlo.</div>
  if (!catalog || !plan)
    return (
      <div className="card row">
        <span className="spinner" />
        <span className="muted">Buscando guiones…</span>
      </div>
    )

  const total = catalog.guiones.length
  const published = catalog.guiones.filter((g) => g.salio).length
  const pending = plan.fresh.length + plan.changed.length + plan.published.length

  return (
    <>
      <div className="muted" style={{ marginBottom: 12 }}>
        {total} guiones listos en el Guionero · {published} ya salieron en reel · actualizado el{' '}
        {new Date(catalog.actualizado).toLocaleDateString()} · leído de{' '}
        {catalog.origen === 'github' ? 'GitHub' : 'la copia de la app'}
      </div>

      <div className="card" style={{ marginBottom: 12 }}>
        <ToggleRow
          label="Incluir los que ya salieron"
          hint="Normalmente no hace falta volver a grabarlos."
          checked={includePublished}
          onChange={(v) => patch({ includePublished: v })}
        />
        <ToggleRow
          label="Incluir promos"
          hint="Roll a Game Expo y similares."
          checked={includePromos}
          onChange={(v) => patch({ includePromos: v })}
        />
        <ToggleRow
          label="Traer lo nuevo al abrir la app"
          hint="Busca guiones nuevos o cambiados cada vez que abres Ludoprompter."
          checked={prefs.autoSync}
          onChange={(v) => patch({ autoSync: v })}
        />
      </div>

      <div className="card" style={{ marginBottom: 12 }}>
        <div>
          <b>{plan.fresh.length}</b> nuevos por traer
        </div>
        <div>
          <b>{plan.changed.length}</b> cambiaron en el Guionero
        </div>
        {plan.published.length > 0 && (
          <div>
            <b>{plan.published.length}</b> ya salieron en reel (se marcan)
          </div>
        )}
        <div className="muted">{plan.same} ya están al día</div>
        {plan.editedHere.length > 0 && (
          <div className="muted" style={{ marginTop: 6 }}>
            {plan.editedHere.length} los editaste aquí y no se tocarán.
          </div>
        )}
      </div>

      <button
        className="btn primary wide big"
        disabled={busy || pending === 0}
        onClick={() => void run(false)}
      >
        {busy ? <span className="spinner" /> : null}
        {pending ? `Traer ${pending} guion${pending === 1 ? '' : 'es'}` : 'Todo al día'}
      </button>
      {plan.editedHere.length > 0 && (
        <button
          className="btn wide"
          style={{ marginTop: 10 }}
          disabled={busy}
          onClick={() => {
            if (confirm('¿Reemplazar también los guiones que editaste aquí?')) void run(true)
          }}
        >
          Reemplazar también los editados aquí
        </button>
      )}
      <div className="muted" style={{ marginTop: 12 }}>
        Las notas de producción entran como «notas»: se ven al editar y no salen en el teleprompter.
      </div>
    </>
  )
}
