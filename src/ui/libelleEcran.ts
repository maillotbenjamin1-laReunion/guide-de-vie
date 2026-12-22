/** Libellé d'un écran pour le bouton retour, y compris les écrans de données (question, réponse). */
import type { Etat } from '../domain/etat'
import { texteReponse } from '../domain/reponses'
import { tagActif } from '../domain/tags'
import { nomEcran } from '../navigation'

export function libelleEcran(chemin: string, etat: Etat): string {
  const q = /^\/q\/([^/]+)(?:\/sous\/[^/]+)?$/.exec(chemin)
  if (q) {
    const question = etat.questions.get(decoderId(q[1]))
    return question && !question.supprimeLe ? question.texte : 'Question'
  }
  if (/^\/q\/[^/]+\/historique$/.test(chemin)) return 'Historique'
  const r = /^\/r\/([^/]+)$/.exec(chemin)
  if (r) return texteReponse(etat, decoderId(r[1])) || 'Réponse'
  if (/^\/filvert\/[^/]+$/.test(chemin)) return 'Fil vert'
  const a = /^\/a\/([^/]+)$/.exec(chemin)
  if (a) {
    const astuce = etat.astuces.get(decoderId(a[1]))
    return astuce && !astuce.supprimeLe ? astuce.situation : 'Astuce'
  }
  const t = /^\/tags\/([^/]+)$/.exec(chemin)
  if (t) return tagActif(etat, decoderId(t[1]))?.nom ?? 'Tag'
  return nomEcran(chemin)
}

/** Chemins des écrans de données (ids encodés : un id importé peut contenir n'importe quel caractère). */
/**
 * Question ouverte depuis un endroit précis (`parent` : `'racine'` ou id de la réponse sous laquelle on l'a touchée) :
 * le fil d'Ariane, « ↔ Aussi sous » et « Retirer d'ici » en dépendent. Sans `parent` (recherche, lien) : le plus
 * court chemin depuis l'Accueil.
 */
export const cheminQuestion = (id: string, parent?: string): string =>
  parent === undefined ? `/q/${encodeURIComponent(id)}` : `/q/${encodeURIComponent(id)}/sous/${encodeURIComponent(parent)}`
export const cheminReponse = (id: string): string => `/r/${encodeURIComponent(id)}`
export const cheminAstuce = (id: string): string => `/a/${encodeURIComponent(id)}`
/** Vue d'un tag (questions du tag, CA-67). */
export const cheminTag = (id: string): string => `/tags/${encodeURIComponent(id)}`
export const cheminHistorique = (questionId: string): string => `${cheminQuestion(questionId)}/historique`
/** Branche du fil vert : la question et ce qu'il y a sous elle (« N questions plus loin », renvois). */
export const cheminBrancheFilVert = (questionId: string): string => `/filvert/${encodeURIComponent(questionId)}`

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

export type EcranDonnees =
  | { type: 'question'; id: string; parent?: string }
  | { type: 'historique'; id: string }
  | { type: 'reponse'; id: string }

/** Lit un chemin d'écran de données (question, historique, réponse), sinon `null`. */
export function lireChemin(chemin: string): EcranDonnees | null {
  let m = /^\/q\/([^/]+)(?:\/sous\/([^/]+))?$/.exec(chemin)
  if (m) return m[2] === undefined ? { type: 'question', id: decoderId(m[1]) } : { type: 'question', id: decoderId(m[1]), parent: decoderId(m[2]) }
  m = /^\/q\/([^/]+)\/historique$/.exec(chemin)
  if (m) return { type: 'historique', id: decoderId(m[1]) }
  m = /^\/r\/([^/]+)$/.exec(chemin)
  if (m) return { type: 'reponse', id: decoderId(m[1]) }
  return null
}
