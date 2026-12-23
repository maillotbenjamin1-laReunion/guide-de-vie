/**
 * « Tout accepter » par type à l'étape 3/3 d'Approfondir (retour #4, CA-85). Pur. Module à part de `session.ts` :
 * celui-ci est dans le bundle d'entrée, et `empechement` tirerait tout `propositions.ts` (chunk Approfondir) avec lui.
 */
import type { Proposition, SessionApprofondir, TypeProposition } from '../../db/types'
import type { Etat } from '../etat'
import { empechement } from './propositions'

/**
 * Types qui ont un « Tout accepter » (retour #4) : pas la science (l'IA peut inventer des sources : chaque avis se
 * vérifie seul) ni les contradictions (chacune peut déclencher l'alerte CA-37 et touche au fil vert).
 */
export const TYPES_EN_LOT: readonly TypeProposition[] = ['question', 'reponse', 'objection']

/** Seuil d'affichage de « Tout accepter » : à 1 carte, il ferait doublon avec son « Accepter ». */
export const MIN_EN_LOT = 2

/**
 * Cartes d'un type que « Tout accepter » accepterait : non traitées (une carte rejetée ou acceptée garde sa décision),
 * acceptables (pas d'empêchement : leur « Accepter » est actif) et pas marquées « existe déjà » (le doublon se trie à
 * la main : « Rejeter » y est le bouton principal). Une carte non traitée dont le texte a été modifié est acceptée
 * avec son texte modifié. Vide pour un type sans « Tout accepter ».
 */
export function acceptablesEnLot(s: SessionApprofondir, type: TypeProposition, etat: Etat): Proposition[] {
  if (!TYPES_EN_LOT.includes(type)) return []
  return s.propositions.filter((p) => p.type === type && p.decision === null && !p.existeDeja && !empechement(p, etat))
}

/** « Tout accepter » d'un type : accepte `acceptablesEnLot`, ne touche à aucune autre carte. */
export function accepterEnLot(s: SessionApprofondir, type: TypeProposition, etat: Etat): SessionApprofondir {
  const ids = new Set(acceptablesEnLot(s, type, etat).map((p) => p.id))
  if (!ids.size) return s
  return { ...s, propositions: s.propositions.map((p) => (ids.has(p.id) ? { ...p, decision: 'acceptee' } : p)) }
}
