/** Clique numa sala: filtra só por ela; clicar de novo na sala já filtrada volta a mostrar todas. */
export function selecionarSala(selecionadas: string[], todas: string[], id: string): string[] {
  return selecionadas.length === 1 && selecionadas[0] === id ? [...todas] : [id]
}
