import { useMemo, useState } from 'react'
import type { RemoteScriptSummary } from '../lib/remote/protocol'

const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/**
 * Lista de grabación del día: se escogen los guiones, se ordenan y el
 * teleprompter pasa de uno al siguiente. La usan la biblioteca, el panel de
 * controles del prompter y el mando (los tres con el mismo aspecto).
 */
export function QueueEditor({
  scripts,
  queue,
  currentId,
  onChange,
  onOpen,
}: {
  scripts: RemoteScriptSummary[]
  queue: string[]
  currentId?: string | null
  onChange: (ids: string[]) => void
  onOpen?: (id: string) => void
}) {
  const [find, setFind] = useState('')
  const [onlyPending, setOnlyPending] = useState(true)
  const byId = useMemo(() => new Map(scripts.map((s) => [s.id, s])), [scripts])
  const items = queue.map((id) => byId.get(id)).filter((x): x is RemoteScriptSummary => !!x)
  const minutes = Math.max(0, Math.round(items.reduce((a, s) => a + s.wordCount, 0) / 140))
  const done = items.filter((s) => s.recorded).length

  const candidates = useMemo(() => {
    const q = fold(find.trim())
    const inQueue = new Set(queue)
    return scripts
      .filter((s) => !inQueue.has(s.id))
      .filter((s) => !onlyPending || (!s.recorded && !s.published))
      .filter((s) => !q || fold(s.title).includes(q))
      .slice(0, 80)
  }, [scripts, queue, find, onlyPending])

  const move = (i: number, dir: -1 | 1) => {
    const next = [...queue]
    const j = i + dir
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }

  return (
    <div>
      <div className="row between" style={{ marginBottom: 8 }}>
        <span className="muted">
          {items.length
            ? `${items.length} guiones · ~${minutes} min · ${done} grabados`
            : 'Todavía no hay nada en la lista de hoy.'}
        </span>
        {items.length > 0 && (
          <button
            className="btn ghost"
            style={{ minHeight: 34 }}
            onClick={() => {
              if (confirm('¿Vaciar la lista del día?')) onChange([])
            }}
          >
            Vaciar
          </button>
        )}
      </div>

      {items.map((s, i) => (
        <div
          className="queue-row"
          key={s.id}
          data-current={s.id === currentId || undefined}
          data-done={s.recorded || undefined}
        >
          <span className="queue-n">{s.recorded ? '✓' : i + 1}</span>
          <button className="grow queue-title" onClick={() => onOpen?.(s.id)} disabled={!onOpen}>
            {s.title}
          </button>
          <button className="btn icon ghost" aria-label="Subir" onClick={() => move(i, -1)}>
            ↑
          </button>
          <button className="btn icon ghost" aria-label="Bajar" onClick={() => move(i, 1)}>
            ↓
          </button>
          <button
            className="btn icon ghost danger"
            aria-label={`Quitar ${s.title}`}
            onClick={() => onChange(queue.filter((x) => x !== s.id))}
          >
            ✕
          </button>
        </div>
      ))}

      <div className="section-title">Añadir a la lista</div>
      <input
        className="input"
        type="search"
        placeholder="Buscar guion…"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        style={{ marginBottom: 8 }}
      />
      <div className="row" style={{ gap: 6, marginBottom: 8 }}>
        <button
          className="chip"
          data-tone={onlyPending ? 'ok' : undefined}
          onClick={() => setOnlyPending(true)}
        >
          Por grabar
        </button>
        <button
          className="chip"
          data-tone={!onlyPending ? 'ok' : undefined}
          onClick={() => setOnlyPending(false)}
        >
          Todos
        </button>
      </div>
      {candidates.length === 0 && <div className="muted">Nada que añadir con ese filtro.</div>}
      {candidates.map((s) => (
        <button key={s.id} className="queue-add" onClick={() => onChange([...queue, s.id])}>
          <span className="grow">{s.title}</span>
          <span className="queue-plus">＋</span>
        </button>
      ))}
    </div>
  )
}
