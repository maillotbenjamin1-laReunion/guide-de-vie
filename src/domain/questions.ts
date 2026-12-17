/**
 * Questions et grandes questions (rangées sous `'racine'` : l'Accueil est la racine). Pur.
 */
import { RACINE, type Question, type Rattachement } from '../db/types'
import { n1 } from './classement'
import type { Etat } from './etat'
import { indexDe } from './index'

/** Question non supprimée, sinon `undefined`. */
export function questionActive(etat: Etat, id: string): Question | undefined {
  const q = etat.questions.get(id)
  return q && !q.supprimeLe ? q : undefined
}

export interface GrandeQuestion {
  question: Question
  rattachement: Rattachement
}

/** Ordre d'affichage : `ordre`, puis date de création, puis id (égalités possibles après une fusion). */
function parOrdre(a: Rattachement, b: Rattachement): number {
  return (
    a.ordre - b.ordre ||
    Date.parse(a.creeLe) - Date.parse(b.creeLe) ||
    (a.questionId < b.questionId ? -1 : a.questionId > b.questionId ? 1 : 0)
  )
}

/** Grandes questions dans l'ordre de l'Accueil (rattachements actifs sous la racine, questions non supprimées). */
export function grandesQuestions(etat: Etat): GrandeQuestion[] {
  const sortie: GrandeQuestion[] = []
  const rs = [...(indexDe(etat).rattachementsParParent.get(RACINE) ?? [])].filter((r) => !r.supprimeLe).sort(parOrdre)
  for (const r of rs) {
    const q = questionActive(etat, r.questionId)
    if (q) sortie.push({ question: q, rattachement: r })
  }
  return sortie
}

export function estGrandeQuestion(etat: Etat, questionId: string): boolean {
  return grandesQuestions(etat).some((g) => g.question.id === questionId)
}

/**
 * La question est-elle dans le fil vert (sa n°1 y entre) ?
 * Étape 4 : seules les grandes questions existent (pas encore de sous-questions), et toute grande question
 * est dans le fil vert. Le calcul complet (parcours des n°1, SPEC §4) arrive avec `filVert.ts` (étape 8).
 */
export const questionDansFilVert = (etat: Etat, questionId: string): boolean => estGrandeQuestion(etat, questionId)

const cacheFilVert = new WeakMap<Etat, ReadonlySet<string>>()

/**
 * Réponses du fil vert (n°1 des questions du fil vert), calculées une fois par état.
 * Même limite que `questionDansFilVert` : remplacé par le parcours complet de `filVert.ts` (étape 8).
 */
export function reponsesFilVert(etat: Etat): ReadonlySet<string> {
  let s = cacheFilVert.get(etat)
  if (!s) {
    s = new Set(grandesQuestions(etat).flatMap((g) => n1(etat, g.question.id) ?? []))
    cacheFilVert.set(etat, s)
  }
  return s
}

/** Prochain `ordre` en bas des grandes questions. */
export function ordreSuivantRacine(etat: Etat): number {
  let max = -1
  for (const r of indexDe(etat).rattachementsParParent.get(RACINE) ?? []) if (!r.supprimeLe && r.ordre > max) max = r.ordre
  return Math.floor(max) + 1
}

/** Questions proposées pour y ranger une réponse : grandes questions dans l'ordre de l'Accueil, puis les autres. */
export function questionsPourRanger(etat: Etat): Question[] {
  const gq = grandesQuestions(etat).map((g) => g.question)
  const deja = new Set(gq.map((q) => q.id))
  const autres = [...etat.questions.values()]
    .filter((q) => !q.supprimeLe && !deja.has(q.id))
    .sort((a, b) => a.texte.localeCompare(b.texte, 'fr'))
  return [...gq, ...autres]
}
