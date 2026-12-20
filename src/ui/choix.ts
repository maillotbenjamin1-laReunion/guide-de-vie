/** Listes proposées par les sélecteurs (`Selecteur.tsx`), pures. */
import { astucesTriees } from '../domain/astuces'
import { reponsesActives } from '../domain/classement'
import type { Etat } from '../domain/etat'
import { reponsesFilVert } from '../domain/filVert'
import { questionsPourRanger } from '../domain/questions'
import { indexRecherche, jetons, type TypeResultat } from '../domain/recherche'
import { versionCourante } from '../domain/reponses'

export const MAX_CHOIX = 25

export interface Choix {
  id: string
  termes: readonly string[]
}

/** Réponses proposées sans requête : celles du fil vert d'abord (ordre de l'Accueil), puis les plus récentes. */
export function reponsesSansRequete(etat: Etat, exclure: ReadonlySet<string>): string[] {
  const dejaVertes = reponsesFilVert(etat)
  const vertes = [...dejaVertes]
  const autres = [...etat.questions.values()]
    .filter((q) => !q.supprimeLe)
    .flatMap((q) => reponsesActives(etat, q.id))
    .filter((r) => !dejaVertes.has(r.id) && versionCourante(etat, r.id))
    .sort((a, b) => (a.creeLe < b.creeLe ? 1 : a.creeLe > b.creeLe ? -1 : 0))
    .map((r) => r.id)
  return [...vertes, ...autres].filter((id) => !exclure.has(id))
}

/** Résultats d'une requête pour un sélecteur ; pour les réponses, celles du fil vert remontent en tête. */
export function choixPour(etat: Etat, type: TypeResultat, requete: string, exclure: ReadonlySet<string>): Choix[] {
  if (jetons(requete).length === 0) {
    const ids =
      type === 'reponse'
        ? reponsesSansRequete(etat, exclure)
        : (type === 'astuce' ? astucesTriees(etat) : questionsPourRanger(etat)).map((x) => x.id).filter((id) => !exclure.has(id))
    return ids.slice(0, MAX_CHOIX).map((id) => ({ id, termes: [] }))
  }
  let trouves = indexRecherche(etat).chercher(requete, { types: [type], exclure })
  if (type === 'reponse') {
    const vert = reponsesFilVert(etat)
    // Tri stable : le fil vert d'abord, chaque partie gardant l'ordre du score.
    trouves = [...trouves].sort((a, b) => Number(vert.has(b.id)) - Number(vert.has(a.id)))
  }
  return trouves.slice(0, MAX_CHOIX).map((t) => ({ id: t.id, termes: t.termes }))
}
