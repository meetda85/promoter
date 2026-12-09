import { packCode, unpackCode, type Link, type LinkStatus } from './link'
import type { AnyMessage } from './protocol'
import { RemoteLink } from './transport'

interface DirectOptions {
  onMessage: (msg: AnyMessage) => void
  onStatus: (status: LinkStatus, detail?: string) => void
  /** Servidor de enlace para el rescate ('' = el mismo que sirve la app). */
  rescueServer?: () => string
}

/** Mensajes internos del enlace: nunca llegan a la app. */
type Internal =
  | { t: '_rescue'; room: string }
  | { t: '_ready' }
  | { t: '_offer'; code: string }
  | { t: '_answer'; code: string }

function randomRoom(): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return 'R' + Array.from(bytes, (b) => abc[b % abc.length]).join('')
}

interface SignalPayload {
  v: number
  t: 'o' | 'a'
  sdp: string
}

/**
 * Enlace punto a punto entre los dos teléfonos, sin servidor de por medio.
 *
 * El único momento en que hace falta un canal externo es el saludo inicial
 * (intercambiar las descripciones de sesión), y ese canal es la cámara: cada
 * lado enseña un QR y el otro lo lee.
 *
 * Sin servidores STUN configurados sólo se recogen candidatos locales, que es
 * justo lo que se quiere: funciona en una wifi sin salida a Internet o en el
 * punto de acceso de un teléfono. Si resulta que sí hay Internet se añade un
 * STUN público, que ayuda en redes donde los dos aparatos no se ven directos.
 */
export class DirectLink implements Link {
  private pc: RTCPeerConnection | null = null
  private dc: RTCDataChannel | null = null
  private opts: DirectOptions
  private lastPayload = ''
  private closed = false

  /*
   * Reconexión. Si la wifi parpadea, WebRTC se recupera solo y basta con
   * esperar. Si la conexión muere del todo hace falta volver a saludarse, y
   * para eso no hay cámara de por medio: los dos teléfonos quedan citados en
   * una sala secreta del servidor de enlace (acordada al emparejarse) y se
   * intercambian ahí el nuevo saludo, sin que nadie escanee nada.
   */
  private role: 'host' | 'remote' | null = null
  private everOpen = false
  private rescueRoom: string | null = null
  private rescue: RemoteLink | null = null
  private discTimer: ReturnType<typeof setTimeout> | null = null
  private lastOffer = 0
  private offering = false

  constructor(opts: DirectOptions) {
    this.opts = opts
  }

  get connected(): boolean {
    return !!this.dc && this.dc.readyState === 'open'
  }

  /** Lado teleprompter, paso 1: genera el código que se enseña como QR. */
  async createOffer(): Promise<string> {
    this.role = 'host'
    const pc = this.newConnection()
    this.bindChannel(pc.createDataChannel('promoter', { ordered: true }))
    await pc.setLocalDescription(await pc.createOffer())
    await waitForIce(pc)
    return packCode({ v: 1, t: 'o', sdp: pc.localDescription!.sdp })
  }

  /** Lado mando: lee el código del teleprompter y devuelve el suyo de vuelta. */
  async acceptOffer(code: string): Promise<string> {
    const data = await unpackCode<SignalPayload>(code)
    if (data.t !== 'o') throw new Error('Ese código no es el del teleprompter')
    this.role = 'remote'

    const pc = this.newConnection()
    pc.ondatachannel = (e) => this.bindChannel(e.channel)
    await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp })
    await pc.setLocalDescription(await pc.createAnswer())
    await waitForIce(pc)
    return packCode({ v: 1, t: 'a', sdp: pc.localDescription!.sdp })
  }

  /** Lado teleprompter, paso 2: lee la respuesta del mando y queda enlazado. */
  async acceptAnswer(code: string): Promise<void> {
    const data = await unpackCode<SignalPayload>(code)
    if (data.t !== 'a') throw new Error('Ese código no es la respuesta del mando')
    if (!this.pc) throw new Error('Genera primero el código del teleprompter')
    await this.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp })
  }

  private newConnection(): RTCPeerConnection {
    this.closeConnection()
    this.closed = false
    const pc = new RTCPeerConnection({
      iceServers: navigator.onLine ? [{ urls: 'stun:stun.l.google.com:19302' }] : [],
    })
    pc.onconnectionstatechange = () => {
      if (this.closed || this.pc !== pc) return
      const st = pc.connectionState
      if (st === 'connected') {
        this.clearDisc()
      } else if (st === 'failed') {
        if (this.everOpen) this.lost()
        else
          this.opts.onStatus(
            'error',
            'No se pudo establecer el enlace directo. Comprueba que los dos aparatos están en la misma wifi.',
          )
      } else if (st === 'disconnected') {
        this.opts.onStatus('retrying', 'Enlace interrumpido · reconectando…')
        // Unos segundos de margen: casi siempre vuelve solo.
        this.clearDisc()
        this.discTimer = setTimeout(() => this.startRescue(), 4000)
      }
    }
    this.pc = pc
    this.opts.onStatus(
      this.everOpen ? 'retrying' : 'connecting',
      this.everOpen ? 'Reconectando…' : undefined,
    )
    return pc
  }

  private bindChannel(dc: RTCDataChannel): void {
    this.dc = dc
    dc.onopen = () => {
      this.lastPayload = ''
      this.everOpen = true
      this.clearDisc()
      this.stopRescue()
      // El teleprompter elige la sala de rescate y se la pasa al mando.
      if (this.role === 'host') {
        if (!this.rescueRoom) this.rescueRoom = randomRoom()
        dc.send(JSON.stringify({ t: '_rescue', room: this.rescueRoom }))
      }
      this.opts.onStatus('open')
    }
    dc.onclose = () => {
      if (this.closed || this.dc !== dc) return
      if (this.everOpen) this.lost()
      else this.opts.onStatus('off')
    }
    dc.onmessage = (e) => {
      let msg: AnyMessage | Internal
      try {
        msg = JSON.parse(String(e.data)) as AnyMessage | Internal
      } catch {
        return /* mensaje ilegible: se descarta */
      }
      if (msg.t === '_rescue') {
        this.rescueRoom = (msg as { room: string }).room
        return
      }
      this.opts.onMessage(msg as AnyMessage)
    }
  }

  send(msg: object): void {
    if (!this.connected) return
    this.dc!.send(JSON.stringify(msg))
  }

  sendIfChanged(msg: object): void {
    const payload = JSON.stringify(msg)
    if (payload === this.lastPayload) return
    this.lastPayload = payload
    if (this.connected) this.dc!.send(payload)
  }

  private closeConnection(): void {
    if (this.dc) {
      this.dc.onopen = this.dc.onclose = this.dc.onmessage = null
      try {
        this.dc.close()
      } catch {
        /* ya estaba cerrado */
      }
      this.dc = null
    }
    if (this.pc) {
      this.pc.onconnectionstatechange = null
      this.pc.ondatachannel = null
      try {
        this.pc.close()
      } catch {
        /* ya estaba cerrada */
      }
      this.pc = null
    }
  }

  close(): void {
    this.closed = true
    this.clearDisc()
    this.stopRescue()
    this.closeConnection()
    this.opts.onStatus('off')
  }

  /* ------------------------------------------------------------ rescate */

  private clearDisc(): void {
    if (this.discTimer) clearTimeout(this.discTimer)
    this.discTimer = null
  }

  private lost(): void {
    this.opts.onStatus('retrying', 'Se cortó el enlace · reconectando…')
    this.startRescue()
  }

  private startRescue(): void {
    if (this.closed || this.rescue || !this.rescueRoom || !this.role) return
    const role = this.role
    const link: RemoteLink = new RemoteLink({
      serverUrl: this.opts.rescueServer?.() || '',
      room: this.rescueRoom,
      role,
      name: 'rescate',
      maxAttempts: 30,
      onStatus: (status) => {
        if (status === 'open' && role === 'remote') link.send({ t: '_ready' })
        if (status === 'error' && !this.connected)
          this.opts.onStatus(
            'error',
            'Se perdió el enlace directo y no hay servidor para reconectar solos. Vuelve a escanear el código.',
          )
      },
      onMessage: (m) => void this.onRescue(m as { t: string }, link),
    })
    this.rescue = link
    link.connect()
  }

  private stopRescue(): void {
    const r = this.rescue
    this.rescue = null
    // Un instante de margen para que salga la última respuesta.
    if (r) setTimeout(() => r.close(), 1500)
  }

  private async onRescue(
    m: { t: string; code?: string; remotes?: number; hostOnline?: boolean },
    link: RemoteLink,
  ): Promise<void> {
    if (this.closed || this.connected) return
    try {
      if (this.role === 'host') {
        const remoteHere =
          m.t === '_ready' || ((m.t === 'peers' || m.t === 'hello') && (m.remotes ?? 0) > 0)
        if (remoteHere && !this.offering && Date.now() - this.lastOffer > 3000) {
          this.offering = true
          this.lastOffer = Date.now()
          try {
            const code = await this.createOffer()
            link.send({ t: '_offer', code })
          } finally {
            this.offering = false
          }
        } else if (m.t === '_answer' && m.code) {
          await this.acceptAnswer(m.code)
        }
      } else {
        if ((m.t === 'peers' || m.t === 'hello') && m.hostOnline) link.send({ t: '_ready' })
        else if (m.t === '_offer' && m.code) {
          const code = await this.acceptOffer(m.code)
          link.send({ t: '_answer', code })
        }
      }
    } catch {
      /* saludo viejo o cruzado: el siguiente intento lo arregla */
    }
  }
}

/**
 * Espera a tener todos los candidatos ICE para que el QR los lleve dentro y no
 * haga falta un segundo intercambio. Con tope de tiempo: en algunas redes el
 * navegador nunca da por cerrada la recolección.
 */
async function waitForIce(pc: RTCPeerConnection, timeoutMs = 2500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return
  await new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', onChange)
      resolve()
    }
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') finish()
    }
    const timer = setTimeout(finish, timeoutMs)
    pc.addEventListener('icegatheringstatechange', onChange)
  })
}
