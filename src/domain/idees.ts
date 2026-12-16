import type { Idee } from '../db/types'
import type { Etat } from './etat'

/** Une idée est « à trier » tant qu'elle n'est ni rangée ni supprimée. */
export const estATrier = (i: Idee): boolean => !i.supprimeLe && !i.rangeeLe

/** Idées à trier, de la plus récente à la plus ancienne. */
export function ideesATrier(etat: Etat): Idee[] {
  return [...etat.idees.values()]
    .filter(estATrier)
    .sort((a, b) => (a.creeLe < b.creeLe ? 1 : a.creeLe > b.creeLe ? -1 : a.id < b.id ? 1 : -1))
}
