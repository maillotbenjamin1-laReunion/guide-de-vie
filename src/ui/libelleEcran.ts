/** Libellé d'un écran pour le bouton retour, y compris les écrans de données (question, réponse). */
import type { Etat } from '../domain/etat'
import { texteReponse } from '../domain/reponses'
import { nomEcran } from '../navigation'

export function libelleEcran(chemin: string, etat: Etat): string {
  const q = /^\/q\/([^/]+)$/.exec(chemin)
  if (q) {
    const question = etat.questions.get(decoderId(q[1]))
    return question && !question.supprimeLe ? question.texte : 'Question'
  }
  if (/^\/q\/[^/]+\/historique$/.test(chemin)) return 'Historique'
  const r = /^\/r\/([^/]+)$/.exec(chemin)
  if (r) return texteReponse(etat, decoderId(r[1])) || 'Réponse'
  return nomEcran(chemin)
}

/** Chemins des écrans de données (ids encodés : un id importé peut contenir n'importe quel caractère). */
export const cheminQuestion = (id: string): string => `/q/${encodeURIComponent(id)}`
export const cheminReponse = (id: string): string => `/r/${encodeURIComponent(id)}`
export const cheminHistorique = (questionId: string): string => `${cheminQuestion(questionId)}/historique`

/**
 * Id lu dans un paramètre de route. wouter applique déjà `decodeURI` au chemin ; on termine avec
 * `decodeURIComponent` (« / », « ? »… encodés), sans planter sur un « % » isolé (id importé quelconque).
 */
export function decoderId(brut: string): string {
  try {
    return decodeURIComponent(brut)
  } catch {
    return brut
  }
}
