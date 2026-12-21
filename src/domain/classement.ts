/**
 * Classement effectif d'une question (SPEC §4 « Classement effectif »). Pur.
 * Le classement stocké (`ClassementVersion`, ajout seul) est normalisé : réponses supprimées retirées,
 * réponses ajoutées depuis (ou venues d'un autre appareil) ajoutées à la fin, `'?'` toujours présent.
 */
import { JSNP, type ClassementVersion, type Question, type Reponse } from '../db/types'
import type { Etat } from './etat'
import { indexDe } from './index'

export interface Classement {
  /** Ids de réponses + `'?'` (« Je ne sais pas encore »), du plus au moins convaincant. */
  ordre: string[]
  /** Réponses écartées (hors classement, gardées pour l'historique). */
  ecartees: string[]
}

/** Réponses non supprimées d'une question, par date de création. */
export function reponsesActives(etat: Etat, questionId: string): Reponse[] {
  const rs = indexDe(etat).reponsesParQuestion.get(questionId) ?? []
  return rs
    .filter((r) => !r.supprimeLe)
    .sort((a, b) => Date.parse(a.creeLe) - Date.parse(b.creeLe) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Dernier classement enregistré (le plus récent), s'il y en a un. */
export function dernierClassement(etat: Etat, questionId: string): ClassementVersion | undefined {
  const l = indexDe(etat).classementsParQuestion.get(questionId)
  return l?.[l.length - 1]
}

/**
 * Normalise un classement stocké d'après les réponses existantes (SPEC §4) : ids inconnus et doublons retirés,
 * `'?'` ajouté à la fin s'il manque, réponses absentes du classement ajoutées en dernier par date de création.
 * `actives` doit être trié par date de création (`reponsesActives`).
 */
export function normaliser(v: Pick<ClassementVersion, 'ordre' | 'ecartees'> | undefined, actives: readonly Reponse[]): Classement {
  const ids = new Set(actives.map((r) => r.id))
  const vus = new Set<string>()
  const ordre: string[] = []
  for (const x of v?.ordre ?? [JSNP]) {
    if (vus.has(x) || (x !== JSNP && !ids.has(x))) continue
    vus.add(x)
    ordre.push(x)
  }
  const ecartees: string[] = []
  for (const x of v?.ecartees ?? []) {
    if (vus.has(x) || !ids.has(x)) continue
    vus.add(x)
    ecartees.push(x)
  }
  if (!vus.has(JSNP)) ordre.push(JSNP)
  for (const r of actives) if (!vus.has(r.id)) ordre.push(r.id)
  return { ordre, ecartees }
}

/**
 * Classement courant : le plus récent des classements enregistrés (date, puis id : après une fusion de deux
 * classements concurrents, tous les appareils retiennent le même), normalisé.
 */
export function classementEffectif(etat: Etat, questionId: string): Classement {
  return normaliser(dernierClassement(etat, questionId), reponsesActives(etat, questionId))
}

/** Liste des classements enregistrés d'une question, du plus ancien au plus récent. */
export const classementsDe = (etat: Etat, questionId: string): readonly ClassementVersion[] =>
  indexDe(etat).classementsParQuestion.get(questionId) ?? []

/** Réponse n°1 (id), ou `null` si « Je ne sais pas encore » est en tête. */
export function n1(etat: Etat, questionId: string): string | null {
  const premier = classementEffectif(etat, questionId).ordre[0]
  return premier === JSNP ? null : premier
}

/** Rang d'une réponse (1 = la plus convaincante, « Je ne sais pas encore » ignoré), `null` si écartée ou inconnue. */
export function rang(etat: Etat, reponseId: string): number | null {
  const r = etat.reponses.get(reponseId)
  if (!r || r.supprimeLe) return null
  const i = classementEffectif(etat, r.questionId)
    .ordre.filter((x) => x !== JSNP)
    .indexOf(reponseId)
  return i < 0 ? null : i + 1
}

export function estEcartee(etat: Etat, reponseId: string): boolean {
  const r = etat.reponses.get(reponseId)
  return !!r && !r.supprimeLe && classementEffectif(etat, r.questionId).ecartees.includes(reponseId)
}

/** Vrai si la question n'a encore aucune réponse, ni classée ni écartée (CA-19 : case n°1 cochée d'office). */
export const sansReponse = (etat: Etat, questionId: string): boolean =>
  !(indexDe(etat).reponsesParQuestion.get(questionId) ?? []).some((r) => !r.supprimeLe)

/**
 * État d'une question (Fonctionnalité 3, CA-55/56) :
 * - `repondue` : une réponse est en tête (n°1) ;
 * - `jsnp` : « Je ne sais pas encore » en tête alors qu'il existe au moins une réponse active, classée ou écartée
 *   (réponses toutes écartées = « je ne sais pas » assumé) ;
 * - `pas_repondue` : aucune réponse active (réponses supprimées ignorées), même si un classement existe.
 * Calculé, rien de stocké ; même règle que `sansReponse` (case n°1 cochée d'office, CA-19).
 */
export type EtatReponse = 'repondue' | 'jsnp' | 'pas_repondue'

export function etatReponse(etat: Etat, questionId: string): EtatReponse {
  if (sansReponse(etat, questionId)) return 'pas_repondue'
  return n1(etat, questionId) === null ? 'jsnp' : 'repondue'
}

const cachePasRepondues = new WeakMap<Etat, readonly Question[]>()

/**
 * Questions non supprimées à l'état `pas_repondue` (CA-59), par date de création puis id. Mises en cache par `Etat`
 * (un `Etat` n'est jamais modifié) : la ligne « Pas encore répondues (N) » de l'Accueil ne recalcule rien d'un rendu
 * à l'autre. Linéaire (questions + réponses), sans calculer de classement.
 */
export function questionsPasRepondues(etat: Etat): readonly Question[] {
  let l = cachePasRepondues.get(etat)
  if (!l) {
    l = [...etat.questions.values()]
      .filter((q) => !q.supprimeLe && sansReponse(etat, q.id))
      .sort((a, b) => Date.parse(a.creeLe) - Date.parse(b.creeLe) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    cachePasRepondues.set(etat, l)
  }
  return l
}

/** Nombre de réponses classées (hors « Je ne sais pas encore » et hors écartées). */
export const nombreClassees = (etat: Etat, questionId: string): number =>
  classementEffectif(etat, questionId).ordre.filter((x) => x !== JSNP).length
