'use client'

import { useCallback, useSyncExternalStore } from 'react'

const EVENTO = 'preferencia-local'

/** Preferência booleana guardada no navegador (localStorage), sincronizada entre componentes. */
export function usePreferencia(chave: string, padrao = false): [boolean, (v: boolean) => void] {
  const assinar = useCallback((cb: () => void) => {
    window.addEventListener(EVENTO, cb)
    window.addEventListener('storage', cb)
    return () => {
      window.removeEventListener(EVENTO, cb)
      window.removeEventListener('storage', cb)
    }
  }, [])
  const valor = useSyncExternalStore(
    assinar,
    () => {
      const v = window.localStorage.getItem(chave)
      return v === null ? padrao : v === '1'
    },
    () => padrao,
  )
  const definir = useCallback(
    (v: boolean) => {
      window.localStorage.setItem(chave, v ? '1' : '0')
      window.dispatchEvent(new Event(EVENTO))
    },
    [chave],
  )
  return [valor, definir]
}
