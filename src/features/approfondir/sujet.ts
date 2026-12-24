import type { CibleSession } from '../../domain/approfondir/prompt'
import type { Etat } from '../../domain/etat'
import { questionActive } from '../../domain/questions'
import { texteReponse } from '../../domain/reponses'

/** F6 : nom de la recherche sur le fil vert (demande « Reprendre / Le remplacer », reprise au démarrage). */
export const SUJET_FIL_VERT = 'Contradictions de ton fil vert'

/** Texte de la cible (question ou réponse), ou `null` si elle n'existe plus ; la recherche F6 existe toujours. */
export function sujetDe(etat: Etat, cible: CibleSession): string | null {
  if (cible.type === 'filvert') return SUJET_FIL_VERT
  if (cible.type === 'question') return questionActive(etat, cible.id)?.texte ?? null
  const r = etat.reponses.get(cible.id)
  if (!r || r.supprimeLe || !questionActive(etat, r.questionId)) return null
  return texteReponse(etat, cible.id)
}
