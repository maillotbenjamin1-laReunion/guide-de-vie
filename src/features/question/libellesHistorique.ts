/** Libellés de l'historique (question et réponse). */
import { JSNP } from '../../db/types'
import type { EntreeQuestion, EntreeScience, LigneHisto } from '../../domain/historique'
import { infoNiveau } from '../../domain/science'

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

/**
 * Titre d'une entrée « Ce qu'en dit la science » (CA-S2) : « science : évaluée Débattu », « science : Hypothèse →
 * Débattu », « science : source vérifiée », « science : remise à zéro (Non évalué) », « science : évaluation
 * confirmée (Débattu) ».
 */
export function titreScience(e: EntreeScience): string {
  const lib = infoNiveau(e.niveau).libelle
  if (e.precedent === undefined) return e.niveau === 'non_evalue' ? 'science : non évaluée' : `science : évaluée « ${lib} »`
  if (e.niveau === 'non_evalue') return e.precedent === 'non_evalue' ? 'science : non évaluée' : 'science : remise à zéro (Non évalué)'
  if (e.precedent !== e.niveau) return `science : « ${infoNiveau(e.precedent).libelle} » → « ${lib} »`
  if (e.sourcesVerifiees > 0) return e.sourcesVerifiees > 1 ? 'science : sources vérifiées' : 'science : source vérifiée'
  return `science : évaluation mise à jour (« ${lib} »)`
}
