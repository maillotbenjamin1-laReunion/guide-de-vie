import type { Cible } from '../../domain/approfondir/prompt'
import type { Etat } from '../../domain/etat'
import { questionActive } from '../../domain/questions'
import { texteReponse } from '../../domain/reponses'

/** Texte de la cible (question ou réponse), ou `null` si elle n'existe plus. */
export function sujetDe(etat: Etat, cible: Cible): string | null {
  if (cible.type === 'question') return questionActive(etat, cible.id)?.texte ?? null
  const r = etat.reponses.get(cible.id)
  if (!r || r.supprimeLe || !questionActive(etat, r.questionId)) return null
  return texteReponse(etat, cible.id)
}
