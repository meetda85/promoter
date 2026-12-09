import { useEffect, useRef } from 'react'
import { pushBack } from '../lib/nav'

/**
 * Mientras `active` sea verdadero, «atrás» llama a `onBack` en vez de salir.
 * Si `onBack` devuelve `true`, la entrada se mantiene (útil para confirmar).
 */
export function useBack(active: boolean, onBack: () => boolean | void): void {
  const ref = useRef(onBack)
  ref.current = onBack
  useEffect(() => {
    if (!active) return
    return pushBack(() => ref.current())
  }, [active])
}
