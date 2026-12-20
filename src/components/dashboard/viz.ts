/** Rampa sequencial azul (100→700) da paleta de referência de data viz. */
export const SEQ_BLUE = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e']
export const SERIES_1 = '#257de0'

/** Cor sequencial para uma fração 0–1 (0 = sem uso → superfície neutra). */
export function corSequencial(x: number): string {
  if (!(x > 0)) return 'var(--viz-empty)'
  const i = Math.min(SEQ_BLUE.length - 1, Math.floor(x * SEQ_BLUE.length))
  return SEQ_BLUE[i]
}

/** Texto legível sobre a célula: escuro nas claras, branco nas escuras. */
export function textoSobre(x: number): string {
  return x >= 0.55 ? '#ffffff' : 'var(--viz-text)'
}

export const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
export const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
