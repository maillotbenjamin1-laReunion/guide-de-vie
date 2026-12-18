/**
 * Fil d'Ariane et endroit courant d'une question (CA-17, CA-28). Pur.
 * Le chemin parcouru vit dans la pile d'écrans de l'onglet : chaque question ouverte depuis une sous-question
 * porte la réponse par laquelle on est passé (`/q/:id/sous/:parent`). À défaut (recherche, lien, rechargement,
 * rangement retiré entre-temps), le plus court chemin depuis l'Accueil.
 */
import { RACINE } from '../db/types'
import { cheminLePlusCourt, parents } from '../domain/arbre'
import type { Etat } from '../domain/etat'
import { couper, surUneLigne } from './texte'
import { lireChemin } from './libelleEcran'

export interface ContexteQuestion {
  /** Questions de la grande question jusqu'à la question affichée (comprise). */
  chemin: string[]
  /** Endroit par lequel on est arrivé : `'racine'`, id de réponse, ou `null` (question sans place). */
  ici: string | null
}

function parLePlusCourt(etat: Etat, questionId: string): ContexteQuestion {
  const c = cheminLePlusCourt(etat, questionId)
  return { chemin: c.questions.length ? c.questions : [questionId], ici: c.parent }
}

function contexteDe(etat: Etat, questionId: string, parent: string | undefined, avant: ContexteQuestion | null): ContexteQuestion {
  const valide = parent !== undefined && parents(etat, questionId).some((r) => r.parentId === parent)
  if (!valide) return parLePlusCourt(etat, questionId)
  if (parent === RACINE) return { chemin: [questionId], ici: RACINE }
  const qParent = etat.reponses.get(parent)!.questionId
  let base = avant && avant.chemin[avant.chemin.length - 1] === qParent ? avant.chemin : parLePlusCourt(etat, qParent).chemin
  // Boucle (possible après une fusion) : on ne répète pas la question dans son propre chemin.
  const i = base.indexOf(questionId)
  if (i >= 0) base = base.slice(0, i)
  return { chemin: [...base, questionId], ici: parent }
}

/** Contexte de la question affichée au sommet de `pile` (ou de la question de la réponse / de l'historique). */
export function contexteQuestion(etat: Etat, pile: readonly string[]): ContexteQuestion | null {
  let courant: ContexteQuestion | null = null
  for (const chemin of pile) {
    const e = lireChemin(chemin)
    if (!e) {
      courant = null
      continue
    }
    if (e.type === 'question') {
      courant = contexteDe(etat, e.id, e.parent, courant)
      continue
    }
    const q = e.type === 'historique' ? e.id : etat.reponses.get(e.id)?.questionId
    if (q === undefined) courant = null
    else if (!courant || courant.chemin[courant.chemin.length - 1] !== q) courant = parLePlusCourt(etat, q)
  }
  return courant
}

/** Libellés du fil d'Ariane : « Accueil », puis les questions ; au-delà de 3, « … » et les 2 dernières (Design D4). */
export function libellesAriane(etat: Etat, chemin: readonly string[]): string[] {
  const noms = chemin.map((id) => couper(surUneLigne(etat.questions.get(id)?.texte ?? '…'), 30))
  return ['Accueil', ...(noms.length > 3 ? ['…', ...noms.slice(-2)] : noms)]
}
