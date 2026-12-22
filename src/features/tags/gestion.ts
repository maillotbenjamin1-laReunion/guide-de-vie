/**
 * Logique pure de la gestion des tags (F3, T7 ; CA-69 à CA-71, Design DT8) : textes des confirmations, choix du
 * sens de « Les fusionner » pour deux tags de même nom, ligne à focaliser après la disparition d'un tag.
 */
import type { Tag } from '../../db/types'
import type { Etat } from '../../domain/etat'
import { compteurs, questionsDuTag } from '../../domain/tags'
import { guillemets } from '../../ui/texte'
import { nbQuestions } from './saisie'

/** Nombre de questions qui portent à la fois `a` et `b` (« 1 question avait déjà les deux. »). */
export function questionsCommunes(etat: Etat, a: string, b: string): number {
  const deB = new Set(questionsDuTag(etat, b).map((q) => q.id))
  return questionsDuTag(etat, a).filter((q) => deB.has(q.id)).length
}

/** Texte de la confirmation « Fusionner « A » dans « B » ? » (CA-70). */
export function texteFusion(source: Tag, cible: Tag, nbSource: number, communes: number): string {
  const a = guillemets(source.nom)
  const b = guillemets(cible.nom)
  const passage =
    nbSource === 0
      ? `${a} n'est sur aucune question.`
      : nbSource === 1
        ? `La question de ${a} passera dans ${b}.`
        : `Les ${nbSource} questions de ${a} passeront dans ${b}.`
  const deja = communes === 0 ? '' : communes === 1 ? ' 1 question avait déjà les deux.' : ` ${communes} questions avaient déjà les deux.`
  return `${passage} ${a} disparaîtra.${deja}`
}

/** Texte de la confirmation « Supprimer le tag « x » ? » (CA-71). */
export function texteSuppression(tag: Tag, n: number): string {
  const x = guillemets(tag.nom)
  if (n === 0) return `${x} n'est sur aucune question.`
  return `${x} sera retiré de ${nbQuestions(n)}. Les questions ne sont pas supprimées.`
}

const aQuestions = (n: number): string => (n === 0 ? 'sans question' : `à ${nbQuestions(n)}`)

/**
 * « Les fusionner » (doublons de nom après une fusion d'appareils) : le tag le moins porté passe dans le plus porté
 * (à égalité, le plus grand id dans le plus petit : même choix sur les deux appareils). Avec 3 tags ou plus, on
 * fusionne deux par deux (le bouton reste tant qu'il y a des doublons).
 */
export function paireDoublon(etat: Etat, groupe: readonly Tag[]): { source: Tag; cible: Tag } {
  const nb = compteurs(etat)
  const tries = [...groupe].sort((x, y) => (nb.get(y.id) ?? 0) - (nb.get(x.id) ?? 0) || (x.id < y.id ? -1 : 1))
  return { cible: tries[0], source: tries[tries.length - 1] }
}

/** Texte de la confirmation de « Les fusionner » (DT8). */
export function texteDoublon(source: Tag, nbSource: number, nbCible: number): string {
  return `Le tag ${guillemets(source.nom)} ${aQuestions(nbSource)} passera dans celui ${aQuestions(nbCible)}. Il n'en restera qu'un.`
}

/** Après la disparition de la ligne `id` : la suivante, sinon la précédente, sinon `null` (focus sur le titre). */
export function voisin(ids: readonly string[], id: string): string | null {
  const i = ids.indexOf(id)
  if (i < 0) return null
  return ids[i + 1] ?? ids[i - 1] ?? null
}
