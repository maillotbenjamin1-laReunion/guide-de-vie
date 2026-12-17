/** Libellés de l'historique (question et réponse). */
import { JSNP } from '../../db/types'
import type { EntreeQuestion, LigneHisto } from '../../domain/historique'

export const VIA: Record<string, string> = { idee: 'depuis une idée', approfondir: 'via Approfondir' }

/** Titre d'une entrée de classement : « classement changé », « réponse écartée », « réponse rétablie »… */
export function titreClassement(e: Extract<EntreeQuestion, { type: 'classement' }>): string {
  const parties: string[] = []
  if (e.ordreChange) parties.push('classement changé')
  if (e.ecartees.length) parties.push(e.ecartees.length > 1 ? 'réponses écartées' : 'réponse écartée')
  if (e.retablies.length) parties.push(e.retablies.length > 1 ? 'réponses rétablies' : 'réponse rétablie')
  return parties.join(' · ') || 'classement enregistré'
}

/** Rangs affichés d'un classement passé (`null` pour « Je ne sais pas encore »). */
export function rangsDe(lignes: readonly LigneHisto[]): (number | null)[] {
  const sortie: (number | null)[] = []
  let n = 0
  for (const l of lignes) sortie.push(l.id === JSNP ? null : ++n)
  return sortie
}
