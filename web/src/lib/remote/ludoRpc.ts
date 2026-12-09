import type { LudoListing } from '../import/ludologos'
import type { RemoteMessage } from './protocol'

/**
 * Preguntas del mando al teleprompter sobre el Guionero (qué hay, traer estos)
 * que esperan respuesta. Cada una lleva un número y se resuelve al volver.
 */
interface Pending {
  ok: (v: unknown) => void
  fail: (e: Error) => void
  timer: ReturnType<typeof setTimeout>
}
const pending = new Map<number, Pending>()
let seq = 0

export function ludoAsk<T>(
  send: (m: RemoteMessage) => void,
  msg: { t: 'ludoList' } | { t: 'ludoImportIds'; ids: string[] },
  timeoutMs = 30000,
): Promise<T> {
  const req = ++seq
  return new Promise<T>((ok, fail) => {
    const timer = setTimeout(() => {
      pending.delete(req)
      fail(new Error('El teleprompter no respondió'))
    }, timeoutMs)
    pending.set(req, { ok: ok as (v: unknown) => void, fail, timer })
    send({ ...msg, req } as RemoteMessage)
  })
}

/** Lo llama el cliente del mando al recibir `ludoReply`. */
export function ludoReply(msg: {
  req: number
  listing?: LudoListing
  text?: string
  error?: string
}) {
  const p = pending.get(msg.req)
  if (!p) return
  pending.delete(msg.req)
  clearTimeout(p.timer)
  if (msg.error) p.fail(new Error(msg.error))
  else p.ok(msg.listing ?? msg.text ?? '')
}
