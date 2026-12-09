import { ludoReply } from '../lib/remote/ludoRpc'
import { create } from 'zustand'
import { DirectLink } from '../lib/remote/direct'
import type { LinkStatus } from '../lib/remote/link'
import { useStore } from './useStore'
import type { RemoteMessage, RemoteScriptDoc, RemoteState } from '../lib/remote/protocol'

interface DirectClientState {
  status: LinkStatus
  detail?: string
  /** Código de respuesta que el teleprompter tiene que escanear. */
  answerCode: string | null
  state: RemoteState | null
  /** Último guion recibido del teleprompter, para editarlo desde aquí. */
  script: RemoteScriptDoc | null
  clearScript: () => void
  busy: boolean
  error: string | null
  /** Ya estuvo enlazado alguna vez: un corte no debe sacar al mando de su pantalla. */
  everOpen: boolean
  accept: (offerCode: string) => Promise<void>
  send: (msg: RemoteMessage) => void
  stop: () => void
}

let link: DirectLink | null = null

/** Lado mando del enlace directo. */
export const useDirectClient = create<DirectClientState>((set, get) => ({
  status: 'off',
  answerCode: null,
  state: null,
  script: null,
  busy: false,
  error: null,
  everOpen: false,

  async accept(offerCode) {
    set({ busy: true, error: null, answerCode: null, everOpen: false })
    try {
      link?.close()
      link = new DirectLink({
        rescueServer: () => useStore.getState().settings.remote.serverUrl,
        onStatus: (status, detail) => {
          set({ status, detail })
          if (status === 'open') {
            set({ everOpen: true, answerCode: null })
            get().send({ t: 'hello' })
          }
        },
        onMessage: (msg) => {
          if (msg.t === 'state') set({ state: (msg as { state: RemoteState }).state })
          if (msg.t === 'script')
            set({ script: (msg as { script: RemoteScriptDoc | null }).script })
          if (msg.t === 'notice') useStore.getState().setToast((msg as { text: string }).text)
          if (msg.t === 'ludoReply') ludoReply(msg as Parameters<typeof ludoReply>[0])
        },
      })
      const code = await link.acceptOffer(offerCode)
      set({ answerCode: code, busy: false })
    } catch (e) {
      set({ busy: false, error: (e as Error).message, status: 'error' })
    }
  },

  send(msg) {
    link?.send(msg)
  },

  clearScript() {
    set({ script: null })
  },

  stop() {
    link?.close()
    link = null
    set({
      status: 'off',
      answerCode: null,
      state: null,
      script: null,
      error: null,
      busy: false,
      everOpen: false,
    })
  },
}))
