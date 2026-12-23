/**
 * Index en mémoire construits à la demande à partir d'un `Etat` (pur, mis en cache).
 * Un `Etat` n'est jamais modifié (`appliquer` en crée un nouveau) : le cache par objet est donc sûr.
 * Évite de parcourir toutes les réponses / versions / classements à chaque ligne affichée.
 */
import type { ClassementVersion, Question, Rattachement, Reponse, ReponseVersion } from '../db/types'
import type { Etat } from './etat'

export interface IndexEtat {
  /** Réponses (y compris supprimées) par question. */
  reponsesParQuestion: ReadonlyMap<string, readonly Reponse[]>
  /** Versions par réponse, de la plus ancienne à la plus récente. */
  versionsParReponse: ReadonlyMap<string, readonly ReponseVersion[]>
  /** Classements par question, du plus ancien au plus récent. */
  classementsParQuestion: ReadonlyMap<string, readonly ClassementVersion[]>
  /** Rattachements (y compris supprimés) par parent (`'racine'` ou id de réponse). */
  rattachementsParParent: ReadonlyMap<string, readonly Rattachement[]>
  /**
   * F5 : versions plus précises par question de départ (`preciseDe`), y compris supprimées (historique : « (supprimée) »),
   * de la plus ancienne à la plus récente.
   */
  precisionsDe: ReadonlyMap<string, readonly Question[]>
}

/** Ordre chronologique stable : `creeLe` (instant), puis id (deux appareils peuvent créer au même instant). */
export function parDate<T extends { creeLe: string; id: string }>(a: T, b: T): number {
  const da = Date.parse(a.creeLe)
  const db = Date.parse(b.creeLe)
  if (da !== db) return da - db
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

function grouper<T>(fiches: Iterable<T>, cle: (f: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const f of fiches) {
    const k = cle(f)
    const l = m.get(k)
    if (l) l.push(f)
    else m.set(k, [f])
  }
  return m
}

const cache = new WeakMap<Etat, IndexEtat>()

export function indexDe(etat: Etat): IndexEtat {
  let i = cache.get(etat)
  if (!i) {
    const versions = grouper(etat.reponseVersions.values(), (v) => v.reponseId)
    for (const l of versions.values()) l.sort(parDate)
    const classements = grouper(etat.classementVersions.values(), (c) => c.questionId)
    for (const l of classements.values()) l.sort(parDate)
    const precisions = grouper(
      [...etat.questions.values()].filter((q) => q.preciseDe),
      (q) => q.preciseDe!,
    )
    for (const l of precisions.values()) l.sort(parDate)
    i = {
      reponsesParQuestion: grouper(etat.reponses.values(), (r) => r.questionId),
      versionsParReponse: versions,
      classementsParQuestion: classements,
      rattachementsParParent: grouper(etat.rattachements.values(), (r) => r.parentId),
      precisionsDe: precisions,
    }
    cache.set(etat, i)
  }
  return i
}
