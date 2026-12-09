import { useEffect, useState } from 'react'
import { useStore } from './state/useStore'
import { useRemoteHost } from './state/useRemoteHost'
import { useKeyRemote, useMediaKeyRemote } from './state/useKeyRemote'
import { Library } from './components/Library'
import { Editor } from './components/Editor'
import { Prompter } from './components/Prompter'
import { RemoteControl } from './components/RemoteControl'
import { useBack } from './state/useBack'
import { autoSyncLudo } from './lib/import/ludologos'
import { useUpdate } from './lib/update'
import { useDirectHost } from './state/useDirectHost'

export default function App() {
  const ready = useStore((s) => s.ready)
  const view = useStore((s) => s.view)
  const editingId = useStore((s) => s.editingId)
  const toast = useStore((s) => s.toast)
  const init = useStore((s) => s.init)
  const setView = useStore((s) => s.setView)
  const mediaKeys = useStore((s) => s.settings.remote.mediaKeys)
  const linkMode = useStore((s) => s.settings.remote.mode)

  const [booted, setBooted] = useState(false)

  useEffect(() => {
    void init().then(() => {
      // El QR del emparejamiento abre directamente el mando.
      if (location.hash.startsWith('#/remote')) setView('remote')
      setBooted(true)
    })
  }, [init, setView])

  // En modo directo no se abre el relay: evita reintentos inútiles cuando la
  // app se sirve desde un alojamiento estático.
  const link = useRemoteHost(view !== 'remote' && linkMode === 'relay')
  // Guiones de Ludólogos: al abrir y al volver a la app (si pasó un rato).
  useEffect(() => {
    if (!booted) return
    let last = 0
    const check = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return
      if (Date.now() - last < 15 * 60 * 1000) return
      last = Date.now()
      const s = useStore.getState()
      autoSyncLudo(s.scripts, s.upsertScripts)
        .then((r) => {
          if (!r || (!r.fresh && !r.changed)) return
          const parts = [
            r.fresh && `${r.fresh} nuevo${r.fresh > 1 ? 's' : ''}`,
            r.changed && `${r.changed} actualizado${r.changed > 1 ? 's' : ''}`,
          ].filter(Boolean)
          useStore.getState().setToast(`Ludólogos: ${parts.join(' · ')}`)
        })
        .catch(() => undefined)
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [booted])

  // Versión nueva descargada: se aplica sola en un momento tranquilo (en la
  // biblioteca y sin enlace directo, que se perdería al recargar). Si no, la
  // biblioteca enseña un botón para actualizar a mano.
  const applyUpdate = useUpdate((s) => s.apply)
  const directHost = useDirectHost((s) => s.status)
  useEffect(() => {
    if (!applyUpdate || !booted || view !== 'library') return
    if (directHost === 'open' || directHost === 'retrying') return
    applyUpdate()
  }, [applyUpdate, booted, view, directHost])

  // «Atrás» en el editor o el prompter vuelve a la biblioteca, no fuera de la app.
  // El mando lleva su propia lógica (pide confirmar antes de desconectar).
  useBack(booted && (view === 'editor' || view === 'prompter'), () => {
    const s = useStore.getState()
    if (s.view === 'prompter') s.stop()
    s.setView('library')
  })

  useKeyRemote()
  useMediaKeyRemote(mediaKeys)

  if (!ready || !booted) {
    return (
      <div className="empty" style={{ paddingTop: '35vh' }}>
        <span className="spinner" style={{ margin: '0 auto' }} />
      </div>
    )
  }

  return (
    <>
      {view === 'library' && <Library link={link} />}
      {view === 'editor' && editingId && <Editor id={editingId} />}
      {view === 'prompter' && <Prompter />}
      {view === 'remote' && <RemoteControl />}
      {toast && <div className="toast">{toast}</div>}
    </>
  )
}
