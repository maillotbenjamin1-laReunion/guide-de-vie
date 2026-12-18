/**
 * Fil vert : les réponses n°1, de question en question depuis les grandes questions (SPEC §4 « Fil vert :
 * algorithme », étapes 1 et 2). Pur, calculé une fois par état.
 *
 * Étape 7 : seul l'emplacement canonique (quelles questions et quelles réponses sont dans le fil vert) est calculé
 * ici ; l'arbre affiché (étape 3 de l'algorithme, renvois « ↔ déjà développée sous … », profondeur, bilan)
 * arrive avec l'onglet Fil vert (étape 8) et réutilisera `placeFilVert`.
 */
import { RACINE } from '../db/types'
import { sousQuestions } from './arbre'
import { n1 } from './classement'
import type { Etat } from './etat'
import { grandesQuestions } from './questions'

export interface PlaceFilVert {
  /** questionId → parent par lequel elle entre dans le fil vert (`'racine'` ou id de la réponse n°1 parente). */
  place: ReadonlyMap<string, string>
  /** Réponses n°1 des questions du fil vert. */
  reponses: ReadonlySet<string>
}

const cache = new WeakMap<Etat, PlaceFilVert>()

/**
 * Parcours EN LARGEUR depuis les grandes questions (ordre de l'Accueil), en ne descendant que par la n°1 :
 * chaque question atteinte l'est à l'endroit le plus proche des grandes questions. Une question déjà placée
 * n'est pas reprise : les boucles (possibles après une fusion) et les doublons sont coupés.
 * Une question dont la n°1 est « Je ne sais pas encore » est dans le fil vert, mais sa branche s'arrête là ;
 * les sous-questions d'une réponse qui n'est pas n°1 n'y sont pas (« branche non retenue »).
 */
export function placeFilVert(etat: Etat): PlaceFilVert {
  let p = cache.get(etat)
  if (!p) {
    const place = new Map<string, string>()
    const reponses = new Set<string>()
    const file: [string, string][] = grandesQuestions(etat).map((g) => [g.question.id, RACINE])
    for (let i = 0; i < file.length; i++) {
      const [q, parent] = file[i]
      if (place.has(q)) continue
      place.set(q, parent)
      const r = n1(etat, q)
      if (!r) continue
      reponses.add(r)
      for (const s of sousQuestions(etat, r)) if (!place.has(s.question.id)) file.push([s.question.id, r])
    }
    p = { place, reponses }
    cache.set(etat, p)
  }
  return p
}

/** La question est-elle dans le fil vert (sa n°1, si elle en a une, y entre) ? */
export const questionDansFilVert = (etat: Etat, questionId: string): boolean => placeFilVert(etat).place.has(questionId)

/** Réponses du fil vert (sert aux pastilles, à la recherche, aux sélecteurs ; plus tard aux contradictions). */
export const reponsesFilVert = (etat: Etat): ReadonlySet<string> => placeFilVert(etat).reponses
