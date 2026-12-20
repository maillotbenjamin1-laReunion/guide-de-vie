/**
 * Astuces (Situation → Astuce → Pourquoi ça marche) et liens « soutient » vers des réponses (CA-46, CA-47).
 * Pur : ni React ni Dexie. Les écritures sont dans `actions.ts`.
 *
 * Références orphelines (astuce, réponse ou question supprimée, fiche pas encore reçue par une fusion) : le lien
 * reste en base tel quel et il est ignoré à l'affichage, comme une contradiction.
 */
import type { Astuce, Soutien } from '../db/types'
import type { Etat } from './etat'
import { questionActive } from './questions'
import { normaliser } from './recherche'
import { versionCourante } from './reponses'

/** Astuce non supprimée, sinon `undefined`. */
export function astuceActive(etat: Etat, id: string): Astuce | undefined {
  const a = etat.astuces.get(id)
  return a && !a.supprimeLe ? a : undefined
}

/** Réponse affichable : non supprimée, sa question non supprimée, avec un texte. */
export function reponseAffichable(etat: Etat, id: string): boolean {
  const r = etat.reponses.get(id)
  return !!r && !r.supprimeLe && !!questionActive(etat, r.questionId) && !!versionCourante(etat, id)
}

/** Astuces non supprimées, de la plus récente à la plus ancienne (une astuce créée apparaît en haut). */
export function astucesTriees(etat: Etat): Astuce[] {
  return [...etat.astuces.values()]
    .filter((a) => !a.supprimeLe)
    .sort((a, b) => {
      const da = Date.parse(a.creeLe)
      const db = Date.parse(b.creeLe)
      if (da !== db) return db - da
      return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
    })
}

/**
 * Mots-déclencheurs saisis « séparés par des virgules » (CA-46) : virgules, points-virgules et retours à la ligne
 * séparent ; espaces et « # » de tête retirés ; vides et doublons (casse, accents) ignorés ; ordre de saisie gardé.
 */
export function lireDeclencheurs(texte: string): string[] {
  const vus = new Set<string>()
  const sortie: string[] = []
  for (const brut of texte.split(/[,;\n\r]+/)) {
    const mot = brut.replace(/^[\s#]+/, '').replace(/\s+/g, ' ').trim()
    const cle = normaliser(mot)
    if (!mot || vus.has(cle)) continue
    vus.add(cle)
    sortie.push(mot)
  }
  return sortie
}

/** Déclencheurs remis en texte pour le champ de saisie (« Modifier »). */
export const texteDeclencheurs = (declencheurs: readonly string[]): string => declencheurs.join(', ')

/* ---------- Liens « soutient » ---------- */

interface IndexSoutiens {
  /** Soutiens actifs par astuce, dans l'ordre de création. */
  parAstuce: ReadonlyMap<string, readonly Soutien[]>
  /** Soutiens actifs par réponse, dans l'ordre de création. */
  parReponse: ReadonlyMap<string, readonly Soutien[]>
}

const cache = new WeakMap<Etat, IndexSoutiens>()

function indexSoutiens(etat: Etat): IndexSoutiens {
  let i = cache.get(etat)
  if (!i) {
    const parAstuce = new Map<string, Soutien[]>()
    const parReponse = new Map<string, Soutien[]>()
    const actifs = [...etat.soutiens.values()]
      .filter((s) => !s.supprimeLe)
      .sort((a, b) => Date.parse(a.creeLe) - Date.parse(b.creeLe) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    for (const s of actifs) {
      parAstuce.set(s.astuceId, [...(parAstuce.get(s.astuceId) ?? []), s])
      parReponse.set(s.reponseId, [...(parReponse.get(s.reponseId) ?? []), s])
    }
    i = { parAstuce, parReponse }
    cache.set(etat, i)
  }
  return i
}

/** Liens « Soutient » affichables d'une astuce (réponse encore là), dans l'ordre où ils ont été faits. */
export function soutiensDeLAstuce(etat: Etat, astuceId: string): Soutien[] {
  return (indexSoutiens(etat).parAstuce.get(astuceId) ?? []).filter((s) => reponseAffichable(etat, s.reponseId))
}

/** Liens « Soutenue par » affichables d'une réponse (astuce encore là), dans l'ordre où ils ont été faits. */
export function soutiensDeLaReponse(etat: Etat, reponseId: string): Soutien[] {
  return (indexSoutiens(etat).parReponse.get(reponseId) ?? []).filter((s) => !!astuceActive(etat, s.astuceId))
}
