/** Messages après une action touchant la science (Design D9.4, D9.7). Pur. */
import type { Etat } from '../../domain/etat'
import { AVERTISSEMENT_CONTRAIRE, nouveauxContraires } from '../../domain/science'

/** Durée du toast d'avertissement doux (D9.7 : toast long, 8 s). */
export const DUREE_AVERTISSEMENT = 8000

export interface MessageToast {
  texte: string
  duree?: number
}

/**
 * Après « Enregistrer » une évaluation : « Évaluation enregistrée », ou l'avertissement doux à la place si une
 * réponse du fil vert devient « Contredit par les preuves » (CA-S9).
 */
export function messageApresEvaluation(avant: Etat, apres: Etat): MessageToast {
  return nouveauxContraires(avant, apres).length
    ? { texte: AVERTISSEMENT_CONTRAIRE, duree: DUREE_AVERTISSEMENT }
    : { texte: 'Évaluation enregistrée' }
}

/**
 * Message d'une action qui peut faire entrer une réponse « contraire » dans le fil vert (changement de n°1,
 * rangement…) : le message de l'action, suivi de l'avertissement doux s'il y a lieu (CA-S9). `null` sinon.
 */
export function avecAvertissement(avant: Etat, apres: Etat, message?: string): MessageToast | null {
  if (!nouveauxContraires(avant, apres).length) return null
  return { texte: message ? `${message}. ${AVERTISSEMENT_CONTRAIRE}` : AVERTISSEMENT_CONTRAIRE, duree: DUREE_AVERTISSEMENT }
}
