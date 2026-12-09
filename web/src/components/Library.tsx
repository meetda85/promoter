import { useMemo, useRef, useState } from 'react'
import { useStore } from '../state/useStore'
import { ACCEPTED_EXTENSIONS, importFiles } from '../lib/import/local'
import { textToHtml } from '../lib/text'
import { Sheet } from './ui'
import { DrivePanel } from './DrivePanel'
import { SettingsView } from './SettingsView'
import { LudoPanel } from './LudoPanel'
import { QueueEditor } from './QueueEditor'
import type { HostLinkInfo } from '../state/useRemoteHost'
import { useUpdate } from '../lib/update'
import { useBack } from '../state/useBack'

export function Library({ link }: { link: HostLinkInfo }) {
  const scripts = useStore((s) => s.scripts)
  const currentId = useStore((s) => s.currentId)
  const createScript = useStore((s) => s.createScript)
  const removeScript = useStore((s) => s.removeScript)
  const openPrompter = useStore((s) => s.openPrompter)
  const openEditor = useStore((s) => s.openEditor)
  const setToast = useStore((s) => s.setToast)
  const applyUpdate = useUpdate((s) => s.apply)

  const [sheet, setSheet] = useState<
    null | 'add' | 'paste' | 'drive' | 'settings' | 'ludo' | 'queue'
  >(null)
  const [paste, setPaste] = useState('')
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilterState] = useState<string>(() => {
    try {
      return localStorage.getItem('ludoprompter.filter') || 'all'
    } catch {
      return 'all'
    }
  })
  const setFilter = (f: string) => {
    setFilterState(f)
    try {
      localStorage.setItem('ludoprompter.filter', f)
    } catch {
      /* da igual */
    }
  }
  const [menuId, setMenuId] = useState<string | null>(null)
  const queue = useStore((s) => s.queue)
  const setQueue = useStore((s) => s.setQueue)
  const setRecorded = useStore((s) => s.setRecorded)
  const removeScripts = useStore((s) => s.removeScripts)

  // Seleccionar varios (para borrar, marcar o mandar a la lista del día).
  const [selecting, setSelecting] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const stopSelecting = () => {
    setSelecting(false)
    setSel(new Set())
  }
  useBack(selecting, stopSelecting)
  const toggleSel = (id: string) =>
    setSel((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const folders = useMemo(
    () => [...new Set(scripts.map((s) => s.folder).filter((f): f is string => !!f))].sort(),
    [scripts],
  )
  const filters: [string, string][] = [
    ['all', 'Todos'],
    ['pending', 'Por grabar'],
    ['recorded', 'Grabados'],
    ['published', 'Ya salieron'],
    ...(folders.length ? ([['mine', 'Míos']] as [string, string][]) : []),
  ]
  const shown = useMemo(() => {
    const fold = (t: string) =>
      t
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    const q = fold(query.trim())
    return scripts.filter((s) => {
      if (filter === 'pending' && (s.recordedAt || s.publishedOn)) return false
      if (filter === 'recorded' && (!s.recordedAt || s.publishedOn)) return false
      if (filter === 'published' && !s.publishedOn) return false
      if (filter === 'mine' && s.folder) return false
      if (!q) return true
      return fold(s.title + ' ' + s.text).includes(q)
    })
  }, [scripts, query, filter])
  const queueItems = queue
    .map((id) => scripts.find((x) => x.id === id))
    .filter((x): x is NonNullable<typeof x> => !!x)
  const queueDone = queueItems.filter((x) => x.recordedAt).length
  const menuScript = menuId ? scripts.find((x) => x.id === menuId) : undefined
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  const shortDate = (iso: string) => {
    const [, m, d] = iso.split('-')
    return `${Number(d)} ${MES[Number(m) - 1] || ''}`
  }

  const onFiles = async (files: FileList | null) => {
    if (!files || !files.length) return
    setBusy(true)
    try {
      const docs = await importFiles(files)
      for (const doc of docs) {
        await createScript({ title: doc.title, html: doc.html, source: 'local' })
      }
      setToast(`${docs.length} guion(es) importado(s)`)
      setSheet(null)
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const remoteTone =
    link.status === 'open'
      ? link.remotes > 0
        ? 'ok'
        : 'warn'
      : link.status === 'off'
        ? 'idle'
        : 'bad'

  return (
    <div className="app">
      <div className="topbar">
        <h1>Ludoprompter</h1>
        {applyUpdate && (
          <button className="chip" data-tone="ok" onClick={applyUpdate}>
            ⬆ Actualizar
          </button>
        )}
        <button
          className="chip"
          data-tone={remoteTone === 'idle' ? undefined : remoteTone}
          onClick={() => setSheet('settings')}
        >
          <span className="dot" />
          {link.status === 'open'
            ? link.remotes > 0
              ? `${link.remotes} mando${link.remotes > 1 ? 's' : ''}`
              : 'Sala lista'
            : 'Sin enlace'}
        </button>
        <button
          className="btn ghost icon"
          onClick={() => setSheet('settings')}
          aria-label="Ajustes"
        >
          ⚙
        </button>
      </div>

      <div className="scroll-area">
        <div className="lib-actions">
          <button className="btn primary" onClick={() => setSheet('add')}>
            + Añadir guion
          </button>
          <button className="btn" onClick={() => setSheet('ludo')}>
            🎲 Ludólogos
          </button>
          <button className="btn" onClick={() => setSheet('queue')}>
            📋 Lista del día{queue.length ? ` (${queue.length})` : ''}
          </button>
        </div>

        {queueItems.length > 0 && (
          <div className="card queue-card">
            <div className="grow" style={{ minWidth: 0 }}>
              <b>Lista del día</b>
              <div className="muted">
                {queueDone} de {queueItems.length} grabados
                {queueItems.find((x) => !x.recordedAt)
                  ? ` · sigue: ${queueItems.find((x) => !x.recordedAt)!.title}`
                  : ' · ¡completa!'}
              </div>
            </div>
            <button
              className="btn primary"
              onClick={() =>
                openPrompter((queueItems.find((x) => !x.recordedAt) || queueItems[0]).id)
              }
            >
              ▶ {queueDone ? 'Continuar' : 'Empezar'}
            </button>
          </div>
        )}

        {scripts.length > 6 && (
          <input
            className="input"
            type="search"
            placeholder="Buscar por juego o por una frase del guion…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ marginBottom: 10 }}
          />
        )}
        {scripts.length > 0 && (
          <div className="chip-row">
            {filters.map(([value, label]) => (
              <button
                key={value}
                className="chip"
                data-tone={filter === value ? 'ok' : undefined}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
            <button
              className="chip"
              data-tone={selecting ? 'ok' : undefined}
              onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
            >
              ☑ Seleccionar
            </button>
          </div>
        )}
        {scripts.length > 0 && shown.length === 0 && (
          <div className="empty">Nada por aquí con ese filtro.</div>
        )}

        {scripts.length === 0 && (
          <div className="empty">
            <div style={{ fontSize: 40, marginBottom: 10 }}>📝</div>
            Todavía no hay guiones.
            <br />
            Impórtalos desde Google Drive, desde un archivo o pégalos a mano.
          </div>
        )}

        <div className="script-list">
          {shown.map((s) => (
            <div
              key={s.id}
              className="script-item"
              data-current={s.id === currentId}
              data-picked={(selecting && sel.has(s.id)) || undefined}
            >
              {selecting && (
                <span className="pick-box" data-on={sel.has(s.id) || undefined}>
                  {sel.has(s.id) ? '✓' : ''}
                </span>
              )}
              <button
                className="grow"
                style={{ textAlign: 'left', background: 'none', minWidth: 0 }}
                onClick={() => (selecting ? toggleSel(s.id) : openPrompter(s.id))}
              >
                <h3>{s.title}</h3>
                <div className="muted">
                  ~{Math.max(1, Math.round(s.wordCount / 140))} min · {s.wordCount} pal.
                  {s.publishedOn && (
                    <span className="badge pub">Salió {shortDate(s.publishedOn)}</span>
                  )}
                  {!s.publishedOn && s.recordedAt && <span className="badge rec">Grabado</span>}
                  {queue.includes(s.id) && <span className="badge queue">Hoy</span>}
                </div>
              </button>
              {!selecting && (
                <>
                  <button
                    className="btn ghost icon rec-toggle"
                    data-on={!!s.recordedAt}
                    aria-pressed={!!s.recordedAt}
                    aria-label={s.recordedAt ? 'Quitar marca de grabado' : 'Marcar como grabado'}
                    onClick={() => {
                      void setRecorded(s.id)
                      setToast(s.recordedAt ? 'Marca de grabado quitada' : '✓ Marcado como grabado')
                    }}
                  >
                    ✓
                  </button>
                  <button
                    className="btn ghost icon"
                    onClick={() => setMenuId(s.id)}
                    aria-label={`Más opciones de ${s.title}`}
                  >
                    ⋯
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {selecting && (
        <div className="select-bar">
          <span className="count">{sel.size} marcados</span>
          <button
            className="btn"
            onClick={() =>
              setSel((p) =>
                shown.every((x) => p.has(x.id)) ? new Set() : new Set(shown.map((x) => x.id)),
              )
            }
          >
            {shown.length && shown.every((x) => sel.has(x.id))
              ? 'Ninguno'
              : `Todos (${shown.length})`}
          </button>
          <button
            className="btn"
            disabled={!sel.size}
            onClick={() => {
              const add = shown
                .filter((x) => sel.has(x.id) && !queue.includes(x.id))
                .map((x) => x.id)
              setQueue([...queue, ...add])
              setToast(`${add.length} añadidos a la lista del día`)
              stopSelecting()
            }}
          >
            📋 A la lista
          </button>
          <button
            className="btn"
            disabled={!sel.size}
            onClick={() => {
              const ids = [...sel]
              const allRec = ids.every((id) => scripts.find((x) => x.id === id)?.recordedAt)
              ids.forEach((id) => void setRecorded(id, !allRec))
              setToast(
                allRec ? 'Marca de grabado quitada' : `✓ ${ids.length} marcados como grabados`,
              )
              stopSelecting()
            }}
          >
            ✓ Grabado
          </button>
          <button
            className="btn danger"
            disabled={!sel.size}
            onClick={async () => {
              const n = sel.size
              if (!confirm(`¿Borrar ${n} guion${n === 1 ? '' : 'es'}? No se puede deshacer.`))
                return
              await removeScripts([...sel])
              setToast(n === 1 ? 'Guion borrado' : `${n} guiones borrados`)
              stopSelecting()
            }}
          >
            🗑 Borrar ({sel.size})
          </button>
        </div>
      )}

      <input
        ref={fileInput}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS}
        style={{ display: 'none' }}
        onChange={(e) => void onFiles(e.target.files)}
      />

      {sheet === 'add' && (
        <Sheet title="Añadir guion" onClose={() => setSheet(null)}>
          <button
            className="btn wide big"
            style={{ marginBottom: 10 }}
            onClick={async () => {
              const s = await createScript({ title: 'Guion sin título' })
              setSheet(null)
              openEditor(s.id)
            }}
          >
            ✏️ Escribir uno nuevo
          </button>
          <button
            className="btn wide big"
            style={{ marginBottom: 10 }}
            onClick={() => setSheet('paste')}
          >
            📋 Pegar texto
          </button>
          <button
            className="btn wide big"
            style={{ marginBottom: 10 }}
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            {busy ? <span className="spinner" /> : '📄'} Importar archivo (.txt .md .docx .rtf
            .html)
          </button>
          <button
            className="btn wide big"
            style={{ marginBottom: 10 }}
            onClick={() => setSheet('drive')}
          >
            ☁️ Google Drive
          </button>
          <button className="btn wide big" onClick={() => setSheet('ludo')}>
            🎲 Guiones de Ludólogos
          </button>
        </Sheet>
      )}

      {sheet === 'paste' && (
        <Sheet
          title="Pegar texto"
          onClose={() => setSheet(null)}
          actions={
            <button
              className="btn primary"
              disabled={!paste.trim()}
              onClick={async () => {
                const firstLine = paste.trim().split('\n')[0].slice(0, 60)
                const s = await createScript({
                  title: firstLine || 'Guion pegado',
                  html: textToHtml(paste),
                  source: 'paste',
                })
                setPaste('')
                setSheet(null)
                openEditor(s.id)
              }}
            >
              Crear
            </button>
          }
        >
          <textarea
            className="input"
            style={{ minHeight: '40vh', resize: 'vertical' }}
            placeholder="Pega aquí el guion…"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
          />
          <div className="muted" style={{ marginTop: 8 }}>
            Las líneas en mayúsculas se convierten en marcadores de sección.
          </div>
        </Sheet>
      )}

      {sheet === 'drive' && (
        <Sheet title="Google Drive" onClose={() => setSheet(null)}>
          <DrivePanel onImported={() => setSheet(null)} />
        </Sheet>
      )}

      {menuScript && (
        <Sheet title={menuScript.title} onClose={() => setMenuId(null)}>
          <div className="menu-list">
            <button
              className="btn wide big primary"
              onClick={() => {
                setMenuId(null)
                openPrompter(menuScript.id)
              }}
            >
              ▶ Leer en el teleprompter
            </button>
            <button
              className="btn wide big"
              onClick={() => {
                setMenuId(null)
                openEditor(menuScript.id)
              }}
            >
              ✎ Editar
            </button>
            <button
              className="btn wide big"
              onClick={() => {
                setQueue(
                  queue.includes(menuScript.id)
                    ? queue.filter((x) => x !== menuScript.id)
                    : [...queue, menuScript.id],
                )
                setToast(
                  queue.includes(menuScript.id)
                    ? 'Quitado de la lista del día'
                    : 'Añadido a la lista del día',
                )
                setMenuId(null)
              }}
            >
              📋{' '}
              {queue.includes(menuScript.id)
                ? 'Quitar de la lista del día'
                : 'Añadir a la lista del día'}
            </button>
            <button
              className="btn wide big"
              onClick={() => {
                void setRecorded(menuScript.id)
                setMenuId(null)
              }}
            >
              ✓ {menuScript.recordedAt ? 'Quitar marca de grabado' : 'Marcar como grabado'}
            </button>
            <button
              className="btn wide big danger"
              onClick={async () => {
                if (confirm(`¿Borrar "${menuScript.title}"?`)) {
                  setMenuId(null)
                  await removeScript(menuScript.id)
                  setToast('Guion borrado')
                }
              }}
            >
              🗑 Borrar
            </button>
          </div>
        </Sheet>
      )}

      {sheet === 'queue' && (
        <Sheet title="Lista del día" onClose={() => setSheet(null)}>
          {queueItems.length > 0 && (
            <button
              className="btn primary wide big"
              style={{ marginBottom: 12 }}
              onClick={() => {
                setSheet(null)
                openPrompter((queueItems.find((x) => !x.recordedAt) || queueItems[0]).id)
              }}
            >
              ▶ {queueDone ? 'Continuar la lista' : 'Empezar la lista'}
            </button>
          )}
          <QueueEditor
            scripts={scripts.map((x) => ({
              id: x.id,
              title: x.title,
              wordCount: x.wordCount,
              recorded: !!x.recordedAt,
              published: !!x.publishedOn,
            }))}
            queue={queue}
            onChange={setQueue}
            onOpen={(id) => {
              setSheet(null)
              openPrompter(id)
            }}
          />
        </Sheet>
      )}

      {sheet === 'ludo' && (
        <Sheet title="Guiones de Ludólogos" onClose={() => setSheet(null)}>
          <LudoPanel onDone={() => setSheet(null)} />
        </Sheet>
      )}

      {sheet === 'settings' && (
        <Sheet title="Ajustes" onClose={() => setSheet(null)}>
          <SettingsView link={link} />
        </Sheet>
      )}
    </div>
  )
}
