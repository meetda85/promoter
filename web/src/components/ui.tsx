import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBack } from '../state/useBack'

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label?: string
}) {
  return (
    <button
      className="switch"
      data-on={checked}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}

export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <div className="row between" style={{ padding: '9px 0' }}>
      <div className="grow">
        <div style={{ fontWeight: 600, fontSize: 15 }}>{label}</div>
        {hint && <div className="muted">{hint}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  )
}

/**
 * Deslizador táctil que no estorba al desplazarse.
 *
 * El `<input type="range">` nativo atrapa el dedo en cuanto lo toca: al querer
 * bajar por el panel de ajustes se cambiaba un valor sin querer o la página no
 * se movía. Este sólo se arrastra si el gesto es claramente horizontal; si es
 * vertical, el navegador desplaza la página como siempre (touch-action: pan-y).
 * Un toque sin arrastrar salta a ese punto.
 */
export function Range({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  label: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const gesture = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null)
  const span = max - min || 1
  const frac = Math.max(0, Math.min(1, (value - min) / span))

  const snap = (v: number) => {
    const stepped = Math.round((v - min) / step) * step + min
    const decimals = (String(step).split('.')[1] || '').length
    return Math.max(min, Math.min(max, Number(stepped.toFixed(decimals))))
  }
  const valueAt = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect()
    // La pista empieza y acaba a medio pulgar de los bordes.
    return snap(min + ((clientX - r.left - 13) / Math.max(1, r.width - 26)) * span)
  }
  const emit = (v: number) => {
    if (v !== value) onChange(v)
  }

  return (
    <div
      ref={ref}
      className="range"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={(e) => {
        gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false }
        // Con ratón o lápiz no hay ambigüedad: se arrastra desde ya.
        if (e.pointerType !== 'touch') {
          gesture.current.dragging = true
          ref.current?.setPointerCapture(e.pointerId)
          emit(valueAt(e.clientX))
        }
      }}
      onPointerMove={(e) => {
        const g = gesture.current
        if (!g || g.id !== e.pointerId) return
        if (!g.dragging) {
          const dx = Math.abs(e.clientX - g.x)
          const dy = Math.abs(e.clientY - g.y)
          if (dy > 8 && dy > dx) {
            gesture.current = null // es un desplazamiento: que lo haga la página
            return
          }
          if (dx < 6) return
          g.dragging = true
          ref.current?.setPointerCapture(e.pointerId)
        }
        emit(valueAt(e.clientX))
      }}
      onPointerUp={(e) => {
        const g = gesture.current
        gesture.current = null
        if (!g || g.id !== e.pointerId) return
        if (!g.dragging) emit(valueAt(e.clientX)) // toque: salta ahí
      }}
      onPointerCancel={() => {
        gesture.current = null
      }}
      onKeyDown={(e) => {
        const big = (max - min) / 10
        const delta =
          e.key === 'ArrowRight' || e.key === 'ArrowUp'
            ? step
            : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
              ? -step
              : e.key === 'PageUp'
                ? big
                : e.key === 'PageDown'
                  ? -big
                  : null
        if (delta === null) return
        e.preventDefault()
        e.stopPropagation()
        emit(snap(value + delta))
      }}
    >
      <div className="range-track">
        <div className="range-fill" style={{ width: `${frac * 100}%` }} />
      </div>
      <div className="range-thumb" style={{ left: `calc(13px + (100% - 26px) * ${frac})` }} />
    </div>
  )
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  onChange,
  format,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  onChange: (v: number) => void
  format?: (v: number) => string
}) {
  const decimals = (String(step).split('.')[1] || '').length
  const nudge = (dir: 1 | -1) =>
    onChange(Math.max(min, Math.min(max, Number((value + dir * step).toFixed(decimals)))))
  return (
    <div className="field">
      <div className="row between">
        <label>{label}</label>
        <div className="stepper">
          <button type="button" aria-label={`Menos ${label}`} onClick={() => nudge(-1)}>
            −
          </button>
          <span className="muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {format ? format(value) : `${Math.round(value * 100) / 100}${suffix}`}
          </span>
          <button type="button" aria-label={`Más ${label}`} onClick={() => nudge(1)}>
            +
          </button>
        </div>
      </div>
      <Range label={label} value={value} min={min} max={max} step={step} onChange={onChange} />
    </div>
  )
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={String(o.value)} data-on={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Sheet({
  title,
  onClose,
  children,
  actions,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  actions?: ReactNode
}) {
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [onClose])

  // «Atrás» en el teléfono cierra el panel en vez de salir de la pantalla.
  useBack(true, onClose)

  // Fuera del árbol del prompter: allí los gestos táctiles están bloqueados
  // para el desplazamiento del texto y el panel no se dejaba desplazar.
  return createPortal(
    <div
      className="sheet-layer"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grabber" />
        <header>
          <h2>{title}</h2>
          {actions}
          <button className="btn ghost icon" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>
        <div className="body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function Swatches({
  colors,
  value,
  onChange,
  allowNone,
}: {
  colors: string[]
  value?: string
  onChange: (color: string | null) => void
  allowNone?: boolean
}) {
  return (
    <div className="swatches">
      {allowNone && (
        <button
          className="swatch"
          data-on={!value}
          onClick={() => onChange(null)}
          aria-label="Sin color"
          style={{
            background:
              'linear-gradient(135deg, transparent 46%, var(--danger) 46%, var(--danger) 54%, transparent 54%)',
          }}
        />
      )}
      {colors.map((c) => (
        <button
          key={c}
          className="swatch"
          data-on={value?.toLowerCase() === c.toLowerCase()}
          style={{ background: c }}
          aria-label={c}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  )
}

export function StatusChip({
  tone,
  children,
}: {
  tone: 'ok' | 'warn' | 'bad' | 'idle'
  children: ReactNode
}) {
  return (
    <span className="chip" data-tone={tone === 'idle' ? undefined : tone}>
      <span className="dot" />
      {children}
    </span>
  )
}
