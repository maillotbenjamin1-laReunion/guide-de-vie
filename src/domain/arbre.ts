/**
 * Arbre des questions (SPEC §4 « Arbre et boucles »). Pur.
 * C'est un GRAPHE : une question peut être rangée sous plusieurs parents (la racine `'racine'` = les grandes
 * questions, ou des réponses). Les boucles sont refusées à la création (`creeraitUneBoucle`), mais une fusion de
 * deux appareils peut en produire : **tout parcours tient un ensemble « déjà vu »** et se termine toujours.
 *
 * Arêtes suivies : question → ses réponses actives (classées puis écartées) → leurs sous-questions actives.
 */
import { JSNP, RACINE, type Question, type Rattachement } from '../db/types'
import { classementEffectif, questionsPasRepondues } from './classement'
import type { Etat } from './etat'
import { indexDe } from './index'
import { grandesQuestions, parOrdre, questionActive } from './questions'

/** Réponse non supprimée dont la question n'est pas supprimée. */
export function reponseVivante(etat: Etat, reponseId: string): boolean {
  const r = etat.reponses.get(reponseId)
  return !!r && !r.supprimeLe && !!questionActive(etat, r.questionId)
}

/** Un parent est-il un endroit valable pour ranger une question (la racine, ou une réponse vivante) ? */
export const parentVivant = (etat: Etat, parentId: string): boolean => parentId === RACINE || reponseVivante(etat, parentId)

export interface SousQuestion {
  question: Question
  rattachement: Rattachement
}

/** Sous-questions d'une réponse, dans leur ordre (rattachements actifs, questions non supprimées). */
export function sousQuestions(etat: Etat, reponseId: string): SousQuestion[] {
  if (!reponseVivante(etat, reponseId)) return []
  const rs = [...(indexDe(etat).rattachementsParParent.get(reponseId) ?? [])].filter((r) => !r.supprimeLe).sort(parOrdre)
  const sortie: SousQuestion[] = []
  for (const r of rs) {
    const q = questionActive(etat, r.questionId)
    if (q) sortie.push({ question: q, rattachement: r })
  }
  return sortie
}

/** Prochain `ordre` sous un parent (en bas de la liste). */
export function ordreSuivant(etat: Etat, parentId: string): number {
  let max = -1
  for (const r of indexDe(etat).rattachementsParParent.get(parentId) ?? []) if (!r.supprimeLe && r.ordre > max) max = r.ordre
  return Math.floor(max) + 1
}

const cacheParents = new WeakMap<Etat, ReadonlyMap<string, readonly Rattachement[]>>()

/**
 * Endroits où une question est rangée : rattachements actifs dont le parent est vivant
 * (la racine d'abord, puis par date de rangement). Vide pour une question supprimée.
 */
export function parents(etat: Etat, questionId: string): readonly Rattachement[] {
  let m = cacheParents.get(etat)
  if (!m) {
    const tous = new Map<string, Rattachement[]>()
    for (const r of etat.rattachements.values()) {
      if (r.supprimeLe || !parentVivant(etat, r.parentId)) continue
      const l = tous.get(r.questionId)
      if (l) l.push(r)
      else tous.set(r.questionId, [r])
    }
    for (const l of tous.values())
      l.sort(
        (a, b) =>
          Number(b.parentId === RACINE) - Number(a.parentId === RACINE) ||
          Date.parse(a.creeLe) - Date.parse(b.creeLe) ||
          (a.parentId < b.parentId ? -1 : a.parentId > b.parentId ? 1 : 0),
      )
    m = tous
    cacheParents.set(etat, m)
  }
  return questionActive(etat, questionId) ? (m.get(questionId) ?? []) : []
}

/** Réponses d'une question dans l'ordre du classement (classées, puis écartées) : l'ordre des parcours. */
export function reponsesDansLOrdre(etat: Etat, questionId: string): string[] {
  const c = classementEffectif(etat, questionId)
  return [...c.ordre.filter((x) => x !== JSNP), ...c.ecartees]
}

/** Questions directement sous une question (par toutes ses réponses), sans doublon, dans l'ordre. */
export function questionsEnfants(etat: Etat, questionId: string): string[] {
  const vus = new Set<string>()
  const sortie: string[] = []
  for (const r of reponsesDansLOrdre(etat, questionId))
    for (const s of sousQuestions(etat, r))
      if (!vus.has(s.question.id)) {
        vus.add(s.question.id)
        sortie.push(s.question.id)
      }
  return sortie
}

/** Questions atteintes depuis `depart` (comprise), en profondeur, sans jamais repasser par une question. */
export function descendants(etat: Etat, depart: string): Set<string> {
  const vus = new Set<string>([depart])
  const pile = [depart]
  while (pile.length) {
    const q = pile.pop()!
    for (const s of questionsEnfants(etat, q))
      if (!vus.has(s)) {
        vus.add(s)
        pile.push(s)
      }
  }
  return vus
}

/**
 * Ranger la question `questionId` sous la réponse `reponseId` ferait-il une boucle (CA-27) ?
 * Vrai si la question de la réponse est la question elle-même ou se trouve déjà plus bas qu'elle,
 * par n'importe laquelle de ses réponses (classées ou écartées).
 */
export function creeraitUneBoucle(etat: Etat, questionId: string, reponseId: string): boolean {
  const r = etat.reponses.get(reponseId)
  if (!r) return false
  return descendants(etat, questionId).has(r.questionId)
}

export interface Chemin {
  /** Questions de la grande question jusqu'à la question visée (comprise). Vide si elle n'a pas de place. */
  questions: string[]
  /** Parent par lequel le chemin arrive sur la question : `'racine'` ou id de réponse ; `null` sans place. */
  parent: string | null
}

interface Noeud {
  q: string
  parent: string
  precedent: Noeud | null
}

/**
 * Parcours en largeur depuis les grandes questions (ordre de l'Accueil, puis ordre des classements) :
 * premier passage de chaque question atteignable, avec le parent par lequel on y arrive.
 */
function parcoursEnLargeur(etat: Etat): Map<string, Noeud> {
  const vus = new Map<string, Noeud>()
  const file: Noeud[] = grandesQuestions(etat).map((g) => ({ q: g.question.id, parent: RACINE, precedent: null }))
  for (let i = 0; i < file.length; i++) {
    const n = file[i]
    if (vus.has(n.q)) continue
    vus.set(n.q, n)
    for (const r of reponsesDansLOrdre(etat, n.q))
      for (const s of sousQuestions(etat, r)) if (!vus.has(s.question.id)) file.push({ q: s.question.id, parent: r, precedent: n })
  }
  return vus
}

const cacheLargeur = new WeakMap<Etat, Map<string, Noeud>>()
function largeur(etat: Etat): Map<string, Noeud> {
  let m = cacheLargeur.get(etat)
  if (!m) {
    m = parcoursEnLargeur(etat)
    cacheLargeur.set(etat, m)
  }
  return m
}

/** Plus court chemin depuis l'Accueil (fil d'Ariane quand on arrive par la recherche, CA-17). */
export function cheminLePlusCourt(etat: Etat, questionId: string): Chemin {
  const n = largeur(etat).get(questionId)
  if (!n) return { questions: [], parent: null }
  const questions: string[] = []
  for (let x: Noeud | null = n; x; x = x.precedent) questions.unshift(x.q)
  return { questions, parent: n.parent }
}

/** Ordre de découverte (parcours en largeur) : les parents passent avant leurs sous-questions. */
const rangDecouverte = (etat: Etat): Map<string, number> => new Map([...largeur(etat).keys()].map((q, i) => [q, i]))

/**
 * Questions non supprimées qu'aucun rangement ne relie aux grandes questions (SPEC §4 `sansPlace`) :
 * n'arrive qu'après une fusion (une suppression les range d'office, CA-29). Par date de création.
 */
export function sansPlace(etat: Etat): Question[] {
  const ok = largeur(etat)
  return [...etat.questions.values()]
    .filter((q) => !q.supprimeLe && !ok.has(q.id))
    .sort((a, b) => Date.parse(a.creeLe) - Date.parse(b.creeLe) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/**
 * Questions à placer dans les grandes questions après un changement (`avant` → `apres`) : celles qui avaient une
 * place et n'en ont plus (CA-29). On ne place que le haut de chaque branche orpheline : ses sous-questions
 * retrouvent leur place à travers elle. Ordre : celui de découverte dans `avant` (parents d'abord).
 */
export function orphelinsAPlacer(avant: Etat, apres: Etat): string[] {
  const avaient = largeur(avant)
  const ont = largeur(apres)
  const rangs = rangDecouverte(avant)
  const perdus = [...avaient.keys()].filter((q) => !ont.has(q) && questionActive(apres, q)).sort((a, b) => rangs.get(a)! - rangs.get(b)!)
  const couverts = new Set<string>()
  const sortie: string[] = []
  for (const q of perdus) {
    if (couverts.has(q)) continue
    sortie.push(q)
    for (const d of descendants(apres, q)) couverts.add(d)
  }
  return sortie
}

export interface PasReponduesParEndroit {
  /** Grandes questions pas encore répondues, dans l'ordre de l'Accueil. */
  grandes: Question[]
  /** Sous-questions (hors grandes questions), dans l'ordre du plus court chemin, avec la réponse par laquelle il arrive. */
  sous: { question: Question; parent: string }[]
  /** Questions sans place (après une fusion), par date de création. */
  sansPlace: Question[]
}

const cachePasRepondues = new WeakMap<Etat, PasReponduesParEndroit>()

/**
 * Questions « Pas encore répondues » rangées par endroit (CA-59, DT4). Chaque question n'apparaît qu'une fois :
 * grande question si elle l'est (même rangée aussi ailleurs), sinon sous-question (parent du plus court chemin),
 * sinon sans place. Mis en cache par `Etat` ; linéaire (le parcours en largeur est lui-même en cache).
 */
export function pasReponduesParEndroit(etat: Etat): PasReponduesParEndroit {
  let p = cachePasRepondues.get(etat)
  if (p) return p
  const vierges = new Set(questionsPasRepondues(etat).map((q) => q.id))
  const grandes = vierges.size ? grandesQuestions(etat).map((g) => g.question).filter((q) => vierges.has(q.id)) : []
  const sous: { question: Question; parent: string }[] = []
  if (vierges.size)
    for (const n of largeur(etat).values()) {
      if (n.parent === RACINE || !vierges.has(n.q)) continue
      const q = questionActive(etat, n.q)
      if (q) sous.push({ question: q, parent: n.parent })
    }
  p = { grandes, sous, sansPlace: vierges.size ? sansPlace(etat).filter((q) => vierges.has(q.id)) : [] }
  cachePasRepondues.set(etat, p)
  return p
}
