import { registerSW } from 'virtual:pwa-register'
import { create } from 'zustand'

/**
 * Actualizaciones de la app instalada.
 *
 * Cada vez que se publica una versión nueva (push a GitHub → el alojamiento
 * vuelve a compilar), los teléfonos la descargan solos en segundo plano. Lo
 * que no hacemos es recargar a ciegas: si estás leyendo, editando o con el
 * mando enlazado, la versión nueva espera a que vuelvas a la biblioteca.
 */
interface UpdateState {
  /** Hay una versión nueva descargada; llamar a esto la pone en marcha. */
  apply: (() => void) | null
  checking: boolean
  check: () => Promise<void>
}

let registration: ServiceWorkerRegistration | undefined

export const useUpdate = create<UpdateState>((set) => ({
  apply: null,
  checking: false,
  async check() {
    if (!registration) return
    set({ checking: true })
    try {
      await registration.update()
    } catch {
      /* sin conexión: ya lo intentará luego */
    } finally {
      set({ checking: false })
    }
  },
}))

export const BUILD_TIME: string = __BUILD_TIME__

if ('serviceWorker' in navigator) {
  // Contesta al service worker nuevo: «esta ventana ya sabe actualizarse sola»
  // (ver public/sw-ludo.js).
  navigator.serviceWorker.addEventListener('message', (e) => {
    if ((e.data as { type?: string } | null)?.type === 'LUDO_PING') e.ports[0]?.postMessage('pong')
  })
  navigator.serviceWorker.startMessages()

  const updateSW = registerSW({
    onNeedRefresh() {
      useUpdate.setState({ apply: () => void updateSW(true) })
    },
    onRegisteredSW(_url, r) {
      registration = r
      if (!r) return
      // Comprobar cada 20 min y cada vez que se vuelve a la app.
      setInterval(() => void useUpdate.getState().check(), 20 * 60 * 1000)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void useUpdate.getState().check()
      })
    },
  })
}
