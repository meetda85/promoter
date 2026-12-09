import { useState } from 'react'
import type { ActionId, Marker, PlaybackStatus, PrompterSettings } from '../lib/types'
import type { PlaybackInfo } from '../state/useStore'
import type { RemoteScriptSummary } from '../lib/remote/protocol'
import { FONT_STACKS } from '../lib/defaults'
import { THEMES } from '../lib/themes'
import { formatTime } from '../lib/text'
import { Range, Segmented, Sheet, Slider, ToggleRow } from './ui'
import { QueueEditor } from './QueueEditor'
import { LudoPanel, type LudoSource } from './LudoPanel'

/**
 * Superficie de control única.
 *
 * La usa tanto el panel de ajustes del propio teleprompter como el teléfono
 * que hace de mando: así el remoto tiene *exactamente* el mismo menú, sin
 * duplicar lógica ni quedarse atrás cuando se añade un ajuste.
 */
export interface Controller {
  settings: PrompterSettings
  status: PlaybackStatus
  info: PlaybackInfo
  markers: Marker[]
  scripts: RemoteScriptSummary[]
  currentId: string | null
  action: (a: ActionId) => void
  set: (path: string, value: unknown) => void
  select: (id: string) => void
  seek: (ratio: number) => void
  jumpMarker: (index: number) => void
  /** Gestión de guiones. Si falta alguna, su botón no se muestra. */
  onEdit?: (id: string) => void
  onNew?: () => void
  onDelete?: (id: string) => void
  /** Borrar varios de una vez. */
  onDeleteMany?: (ids: string[]) => void
  /** Lista de grabación del día. */
  queue?: string[]
  setQueue?: (ids: string[]) => void
  setRecorded?: (id: string, value: boolean) => void
  /** Escoger y traer guiones del Guionero Ludólogos al teleprompter. */
  ludo?: LudoSource
}

type Tab = 'play' | 'text' | 'look' | 'read' | 'scripts'

const TABS: { value: Tab; label: string }[] = [
  { value: 'play', label: 'Marcha' },
  { value: 'text', label: 'Texto' },
  { value: 'look', label: 'Color' },
  { value: 'read', label: 'Lectura' },
  { value: 'scripts', label: 'Guiones' },
]

export function ControlPanel({
  c,
  initialTab = 'play',
  showTransport = true,
  extraSide,
}: {
  c: Controller
  initialTab?: Tab
  showTransport?: boolean
  /** Algo más para la columna fija (p. ej. la lista del día). */
  extraSide?: React.ReactNode
}) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [find, setFind] = useState('')
  const [ludoOpen, setLudoOpen] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const toggleSel = (id: string) =>
    setSel((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const stopSelecting = () => {
    setSelecting(false)
    setSel(new Set())
  }
  const [scriptsView, setScriptsView] = useState<'all' | 'pending' | 'queue'>(
    c.queue?.length ? 'queue' : 'all',
  )
  const fold = (t: string) =>
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  const foundScripts = c.scripts.filter(
    (s) =>
      (scriptsView !== 'pending' || (!s.recorded && !s.published)) &&
      (!find.trim() || fold(s.title).includes(fold(find.trim()))),
  )
  const queue = c.queue || []
  const current = c.scripts.find((s) => s.id === c.currentId)
  const qi = c.currentId ? queue.indexOf(c.currentId) : -1
  const nextInQueue = qi >= 0 ? c.scripts.find((s) => s.id === queue[qi + 1]) : undefined
  const p = c.settings
  const playing = c.status === 'playing' || c.status === 'countdown'

  return (
    <div className="cp-wrap">
      <div className="cp" data-tab={tab}>
        <div className="cp-tabs">
          <Segmented options={TABS} value={tab} onChange={setTab} />
        </div>

        {/* Siempre a mano: en pantallas anchas va fijo a la izquierda; en el
          teléfono sólo aparece en la pestaña «Marcha». */}
        <div className="cp-side">
          {showTransport && (
            <>
              <button
                className="btn primary wide big-play"
                onClick={() => c.action('toggle')}
                style={{ marginBottom: 10 }}
              >
                {playing ? '❚❚  Pausa' : '▶  Reproducir'}
              </button>
              <div className="remote-transport" style={{ marginBottom: 14 }}>
                <button className="btn" onClick={() => c.action('restart')} title="Al principio">
                  ⏮
                </button>
                <button className="btn" onClick={() => c.action('pageUp')} title="Retroceder">
                  ⤒
                </button>
                <button className="btn" onClick={() => c.action('pageDown')} title="Avanzar">
                  ⤓
                </button>
                <button className="btn" onClick={() => c.action('library')} title="Biblioteca">
                  ☰
                </button>
              </div>
            </>
          )}

          <div className="card">
            <div className="row between" style={{ marginBottom: 10 }}>
              <span className="muted">Transcurrido {formatTime(c.info.elapsed)}</span>
              <span className="muted">Faltan {formatTime(c.info.remaining)}</span>
            </div>
            <Range
              label="Posición en el guion"
              min={0}
              max={1000}
              value={Math.round(c.info.progress * 1000)}
              onChange={(v) => c.seek(v / 1000)}
            />
          </div>

          {current && qi >= 0 && (
            <div className="card side-box">
              <div className="row between" style={{ marginBottom: 8 }}>
                <b>Lista del día</b>
                <span className="muted">
                  {qi + 1} de {queue.length}
                </span>
              </div>
              <div className="muted" style={{ marginBottom: 10 }}>
                {nextInQueue ? <>Sigue: {nextInQueue.title}</> : 'Es el último de la lista.'}
              </div>
              <button
                className="btn primary wide"
                style={{ marginBottom: 8 }}
                onClick={() => c.action('recordedNext')}
              >
                {nextInQueue ? '✓ Grabado y siguiente' : '✓ Grabado'}
              </button>
              <div className="row" style={{ gap: 8 }}>
                <button
                  className="btn grow"
                  onClick={() => c.action('prevScript')}
                  disabled={qi === 0}
                >
                  ← Anterior
                </button>
                <button
                  className="btn grow"
                  onClick={() => c.action('nextScript')}
                  disabled={!nextInQueue}
                >
                  Siguiente →
                </button>
              </div>
            </div>
          )}
          {current && qi < 0 && c.setRecorded && (
            <button
              className="btn wide side-box"
              style={
                current.recorded
                  ? { color: 'var(--accent)', borderColor: 'var(--accent)' }
                  : undefined
              }
              onClick={() => c.setRecorded?.(current.id, !current.recorded)}
            >
              {current.recorded ? '✓ Grabado' : 'Marcar como grabado'}
            </button>
          )}
          {extraSide}
        </div>

        <div className="cp-content">
          {tab === 'play' && (
            <>
              <div className="section-title">Velocidad</div>
              <div className="card">
                <div style={{ marginBottom: 12 }}>
                  <Segmented
                    options={[
                      { value: 'scale', label: 'Manual' },
                      { value: 'wpm', label: 'Palabras/min' },
                    ]}
                    value={p.speedUnit}
                    onChange={(v) => c.set('prompter.speedUnit', v)}
                  />
                </div>
                {p.speedUnit === 'scale' ? (
                  <Slider
                    label="Ritmo"
                    value={p.speed}
                    min={1}
                    max={100}
                    onChange={(v) => c.set('prompter.speed', v)}
                  />
                ) : (
                  <Slider
                    label="Palabras por minuto"
                    value={p.wpm}
                    min={40}
                    max={400}
                    step={5}
                    onChange={(v) => c.set('prompter.wpm', v)}
                  />
                )}
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn grow" onClick={() => c.action('speedDown')}>
                    − Más lento
                  </button>
                  <button className="btn grow" onClick={() => c.action('speedUp')}>
                    Más rápido +
                  </button>
                </div>
              </div>

              <div className="section-title">Arranque</div>
              <div className="card">
                <Slider
                  label="Cuenta atrás"
                  value={p.countdown}
                  min={0}
                  max={10}
                  onChange={(v) => c.set('prompter.countdown', v)}
                  format={(v) => (v === 0 ? 'sin cuenta atrás' : `${v} s`)}
                />
                <ToggleRow
                  label="Repetir en bucle"
                  hint="Al llegar al final vuelve al principio"
                  checked={p.loop}
                  onChange={(v) => c.set('prompter.loop', v)}
                />
                <ToggleRow
                  label="Pantalla completa al reproducir"
                  checked={p.fullscreenOnPlay}
                  onChange={(v) => c.set('prompter.fullscreenOnPlay', v)}
                />
                <ToggleRow
                  label="Mantener la pantalla encendida"
                  checked={p.keepAwake}
                  onChange={(v) => c.set('prompter.keepAwake', v)}
                />
                <ToggleRow
                  label="Tocar la pantalla para pausar"
                  checked={p.tapToToggle}
                  onChange={(v) => c.set('prompter.tapToToggle', v)}
                />
              </div>
            </>
          )}

          {tab === 'text' && (
            <>
              <div className="card">
                <div className="field">
                  <label>Tipografía</label>
                  <select
                    className="input"
                    value={p.fontFamily}
                    onChange={(e) => c.set('prompter.fontFamily', e.target.value)}
                  >
                    {FONT_STACKS.map((f) => (
                      <option key={f.id} value={f.stack}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Slider
                  label="Tamaño de letra"
                  value={p.fontSize}
                  min={16}
                  max={240}
                  onChange={(v) => c.set('prompter.fontSize', v)}
                  suffix=" px"
                />
                <div className="row" style={{ gap: 8, marginBottom: 14 }}>
                  <button className="btn grow" onClick={() => c.action('fontDown')}>
                    A−
                  </button>
                  <button className="btn grow" onClick={() => c.action('fontUp')}>
                    A+
                  </button>
                </div>
                <Slider
                  label="Interlineado"
                  value={p.lineHeight}
                  min={1}
                  max={2.6}
                  step={0.05}
                  onChange={(v) => c.set('prompter.lineHeight', v)}
                />
                <Slider
                  label="Espaciado entre letras"
                  value={p.letterSpacing}
                  min={-2}
                  max={12}
                  step={0.5}
                  onChange={(v) => c.set('prompter.letterSpacing', v)}
                  suffix=" px"
                />
                <Slider
                  label="Grosor"
                  value={p.fontWeight}
                  min={300}
                  max={900}
                  step={100}
                  onChange={(v) => c.set('prompter.fontWeight', v)}
                />
                <Slider
                  label="Ancho del texto"
                  value={p.contentWidth}
                  min={40}
                  max={100}
                  onChange={(v) => c.set('prompter.contentWidth', v)}
                  suffix=" %"
                />
                <div className="field">
                  <label>Alineación</label>
                  <Segmented
                    options={[
                      { value: 'left', label: 'Izquierda' },
                      { value: 'center', label: 'Centro' },
                      { value: 'right', label: 'Derecha' },
                    ]}
                    value={p.textAlign}
                    onChange={(v) => c.set('prompter.textAlign', v)}
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'look' && (
            <>
              <div className="section-title">Contraste</div>
              <div className="card">
                <div className="swatches" style={{ gap: 10 }}>
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => c.set('prompter.theme', t.id)}
                      className="swatch"
                      data-on={p.theme === t.id}
                      title={t.name}
                      aria-label={t.name}
                      style={{
                        width: 54,
                        height: 44,
                        background: t.id === 'custom' ? p.customBg : t.bg,
                        color: t.id === 'custom' ? p.customFg : t.fg,
                        display: 'grid',
                        placeItems: 'center',
                        fontWeight: 800,
                        fontSize: 17,
                      }}
                    >
                      Aa
                    </button>
                  ))}
                </div>
                <div className="muted" style={{ marginTop: 8 }}>
                  {THEMES.find((t) => t.id === p.theme)?.name}
                </div>

                {p.theme === 'custom' && (
                  <div className="row" style={{ gap: 12, marginTop: 12 }}>
                    <div className="field grow">
                      <label>Fondo</label>
                      <input
                        className="input"
                        type="color"
                        value={p.customBg}
                        onChange={(e) => c.set('prompter.customBg', e.target.value)}
                      />
                    </div>
                    <div className="field grow">
                      <label>Texto</label>
                      <input
                        className="input"
                        type="color"
                        value={p.customFg}
                        onChange={(e) => c.set('prompter.customFg', e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div style={{ marginTop: 12 }}>
                  <Slider
                    label="Intensidad del texto"
                    value={p.brightness}
                    min={0.25}
                    max={1}
                    step={0.05}
                    onChange={(v) => c.set('prompter.brightness', v)}
                    format={(v) => `${Math.round(v * 100)} %`}
                  />
                  <Slider
                    label="Oscurecer el fondo"
                    value={p.bgDim}
                    min={0}
                    max={0.85}
                    step={0.05}
                    onChange={(v) => c.set('prompter.bgDim', v)}
                    format={(v) => `${Math.round(v * 100)} %`}
                  />
                </div>
              </div>

              <div className="section-title">Espejo y giro</div>
              <div className="card">
                <ToggleRow
                  label="Espejo horizontal"
                  hint="Para cristal de teleprompter (beam splitter)"
                  checked={p.mirrorH}
                  onChange={(v) => c.set('prompter.mirrorH', v)}
                />
                <ToggleRow
                  label="Espejo vertical"
                  hint="Cuando la cámara mira desde arriba"
                  checked={p.mirrorV}
                  onChange={(v) => c.set('prompter.mirrorV', v)}
                />
                <div className="field" style={{ marginTop: 12, marginBottom: 0 }}>
                  <label>Giro de la imagen</label>
                  <Segmented
                    options={[
                      { value: 0, label: '0°' },
                      { value: 90, label: '90°' },
                      { value: 180, label: '180°' },
                      { value: 270, label: '270°' },
                    ]}
                    value={p.rotation}
                    onChange={(v) => c.set('prompter.rotation', v)}
                  />
                  <div className="muted">
                    Para el teléfono montado de lado en el soporte. El texto y las guías giran con
                    él; los botones se quedan donde están tus dedos.
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'read' && (
            <>
              <div className="card">
                <div className="field">
                  <label>Guía de lectura</label>
                  <Segmented
                    options={[
                      { value: 'none', label: 'Nada' },
                      { value: 'line', label: 'Línea' },
                      { value: 'arrows', label: 'Flechas' },
                      { value: 'both', label: 'Ambas' },
                      { value: 'band', label: 'Franja' },
                    ]}
                    value={p.focusStyle}
                    onChange={(v) => c.set('prompter.focusStyle', v)}
                  />
                </div>
                <Slider
                  label="Altura de la guía"
                  value={p.focusPosition}
                  min={0.1}
                  max={0.85}
                  step={0.01}
                  onChange={(v) => c.set('prompter.focusPosition', v)}
                  format={(v) => `${Math.round(v * 100)} % de la pantalla`}
                />
                <Slider
                  label="Margen superior del texto"
                  value={p.paddingTop}
                  min={0}
                  max={80}
                  onChange={(v) => c.set('prompter.paddingTop', v)}
                  suffix=" %"
                />
                <ToggleRow
                  label="Barra de progreso"
                  checked={p.showProgress}
                  onChange={(v) => c.set('prompter.showProgress', v)}
                />
                <ToggleRow
                  label="Tiempo transcurrido"
                  checked={p.showTimer}
                  onChange={(v) => c.set('prompter.showTimer', v)}
                />
                <ToggleRow
                  label="Tiempo restante"
                  checked={p.showRemaining}
                  onChange={(v) => c.set('prompter.showRemaining', v)}
                />
                <ToggleRow
                  label="Ocultar notas"
                  hint="Las notas del guion no se muestran al leer"
                  checked={p.hideNotes}
                  onChange={(v) => c.set('prompter.hideNotes', v)}
                />
              </div>

              {c.markers.length > 0 && (
                <>
                  <div className="section-title">Marcadores</div>
                  <div className="card">
                    {c.markers.map((m, i) => (
                      <button
                        key={m.id}
                        className="btn wide"
                        style={{
                          justifyContent: 'flex-start',
                          marginBottom: 6,
                          paddingLeft: 12 + (m.level - 1) * 12,
                          borderColor: c.info.currentMarker === i ? 'var(--accent)' : undefined,
                        }}
                        onClick={() => c.jumpMarker(i)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {tab === 'scripts' && (
            <div className="card">
              <div style={{ marginBottom: 12 }}>
                <Segmented
                  options={[
                    { value: 'all' as const, label: 'Todos' },
                    { value: 'pending' as const, label: 'Por grabar' },
                    ...(c.setQueue
                      ? [{ value: 'queue' as const, label: `Lista del día (${queue.length})` }]
                      : []),
                  ]}
                  value={scriptsView}
                  onChange={setScriptsView}
                />
              </div>

              {scriptsView === 'queue' && c.setQueue && (
                <QueueEditor
                  scripts={c.scripts}
                  queue={queue}
                  currentId={c.currentId}
                  onChange={c.setQueue}
                  onOpen={c.select}
                />
              )}

              {scriptsView !== 'queue' && c.onNew && !selecting && (
                <button
                  className="btn wide"
                  style={{ marginBottom: 10 }}
                  onClick={() => c.onNew?.()}
                >
                  + Guion nuevo
                </button>
              )}

              {scriptsView !== 'queue' && c.ludo && !selecting && (
                <button
                  className="btn wide"
                  style={{ marginBottom: 10 }}
                  onClick={() => setLudoOpen(true)}
                >
                  🎲 Traer guiones de Ludólogos
                </button>
              )}

              {scriptsView !== 'queue' && c.onDeleteMany && foundScripts.length > 0 && (
                <button
                  className="btn wide"
                  style={{ marginBottom: 10 }}
                  onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
                >
                  {selecting ? 'Terminar selección' : '☑ Seleccionar varios'}
                </button>
              )}

              {c.scripts.length === 0 && <div className="muted">No hay guiones todavía.</div>}

              {scriptsView !== 'queue' && c.scripts.length > 6 && (
                <input
                  className="input"
                  type="search"
                  placeholder="Buscar guion…"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  style={{ marginBottom: 10 }}
                />
              )}

              {scriptsView !== 'queue' &&
                selecting &&
                foundScripts.map((s) => (
                  <button
                    key={s.id}
                    className="pick-row"
                    data-on={sel.has(s.id) || undefined}
                    onClick={() => toggleSel(s.id)}
                  >
                    <span className="pick-box">{sel.has(s.id) ? '✓' : ''}</span>
                    <span className="grow pick-title">{s.title}</span>
                    <span className="muted" style={{ whiteSpace: 'nowrap' }}>
                      {s.published ? '✓ salió' : s.recorded ? '✓ grabado' : ''}
                    </span>
                  </button>
                ))}

              {scriptsView !== 'queue' && selecting && (
                <div className="pick-bar cp-pick-bar">
                  <button
                    className="btn"
                    onClick={() =>
                      setSel((p) =>
                        foundScripts.every((s) => p.has(s.id))
                          ? new Set()
                          : new Set(foundScripts.map((s) => s.id)),
                      )
                    }
                  >
                    {foundScripts.every((s) => sel.has(s.id))
                      ? 'Ninguno'
                      : `Todos (${foundScripts.length})`}
                  </button>
                  <span className="muted">{sel.size} marcados</span>
                  <button
                    className="btn danger"
                    disabled={!sel.size}
                    onClick={() => {
                      if (!confirm(`¿Borrar ${sel.size} guion${sel.size === 1 ? '' : 'es'}?`))
                        return
                      c.onDeleteMany?.([...sel])
                      stopSelecting()
                    }}
                  >
                    🗑 Borrar ({sel.size})
                  </button>
                </div>
              )}

              {scriptsView !== 'queue' &&
                !selecting &&
                foundScripts.map((s) => (
                  <div className="row" key={s.id} style={{ gap: 6, marginBottom: 8 }}>
                    <button
                      className="btn grow"
                      style={{
                        justifyContent: 'space-between',
                        borderColor: s.id === c.currentId ? 'var(--accent)' : undefined,
                      }}
                      onClick={() => c.select(s.id)}
                    >
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {s.title}
                      </span>
                      <span className="muted" style={{ whiteSpace: 'nowrap' }}>
                        {s.published ? '✓ salió' : s.recorded ? '✓ grabado' : `${s.wordCount} pal.`}
                      </span>
                    </button>
                    {c.onEdit && (
                      <button
                        className="btn icon"
                        aria-label={`Editar ${s.title}`}
                        onClick={() => c.onEdit?.(s.id)}
                      >
                        ✎
                      </button>
                    )}
                    {c.onDelete && (
                      <button
                        className="btn icon danger"
                        aria-label={`Borrar ${s.title}`}
                        onClick={() => {
                          if (confirm(`¿Borrar «${s.title}»?`)) c.onDelete?.(s.id)
                        }}
                      >
                        🗑
                      </button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
      {ludoOpen && c.ludo && (
        <Sheet title="Guiones de Ludólogos" onClose={() => setLudoOpen(false)}>
          <LudoPanel source={c.ludo} onDone={() => setLudoOpen(false)} />
        </Sheet>
      )}
    </div>
  )
}
