'use client'

import { useSyncExternalStore } from 'react'

const CONSULTA = '(max-width: 767px)'

function assinar(cb: () => void) {
  const mql = window.matchMedia(CONSULTA)
  mql.addEventListener('change', cb)
  return () => mql.removeEventListener('change', cb)
}

/** true em telas de celular (< 768px). No servidor, false. */
export function useTelaPequena(): boolean {
  return useSyncExternalStore(
    assinar,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  )
}
