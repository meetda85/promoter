/**
 * Pila del botón «atrás».
 *
 * En Android el botón o gesto de atrás (y en iOS el deslizar desde el borde)
 * recorre el historial del navegador. Sin esto, «atrás» en el editor o en el
 * prompter sacaba de la app o la dejaba en un sitio raro. Cada pantalla o
 * panel abierto se apunta aquí: al pulsar atrás se cierra lo de más arriba.
 *
 * Al cerrar algo desde la propia interfaz (la ✕, la flecha) hay que quitar
 * también su entrada del historial. Se hace al final del turno y en bloque:
 * así cerrar un panel y abrir otro en el mismo toque reutiliza la entrada en
 * vez de pelearse con un `history.back()` asíncrono.
 */

type Handler = () => boolean | void

interface Entry {
  handler: Handler
}

const stack: Entry[] = []
let ignorePops = 0
let pendingBacks = 0
let timer: ReturnType<typeof setTimeout> | null = null
/** Dirección al quitar entradas: cerrar un panel no debe cambiar la URL. */
let keepUrl: string | null = null

function flush() {
  timer = null
  if (pendingBacks <= 0) return
  const n = pendingBacks
  pendingBacks = 0
  ignorePops++
  keepUrl = location.href
  history.go(-n)
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) {
      ignorePops--
      if (keepUrl && keepUrl !== location.href) history.replaceState(history.state, '', keepUrl)
      keepUrl = null
      return
    }
    const top = stack.pop()
    if (!top) return
    // `true` = «me quedo»: se vuelve a poner la entrada (p. ej. para confirmar).
    if (top.handler() === true) {
      stack.push(top)
      history.pushState({ ludo: stack.length }, '', location.href)
    }
  })
}

/**
 * Apunta algo que se cierra con «atrás». Devuelve la función que lo quita
 * (llámala cuando se cierre por otra vía).
 */
export function pushBack(handler: Handler): () => void {
  const entry: Entry = { handler }
  stack.push(entry)
  if (pendingBacks > 0) pendingBacks--
  else history.pushState({ ludo: stack.length }, '', location.href)

  return () => {
    const i = stack.indexOf(entry)
    if (i < 0) return
    stack.splice(i, 1)
    pendingBacks++
    if (!timer) timer = setTimeout(flush, 0)
  }
}
