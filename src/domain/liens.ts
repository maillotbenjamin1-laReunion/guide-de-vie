/**
 * Historique des liens à id déterministe (rangement `Rattachement`, `Contradiction`, `Soutien`, `QuestionTag`). Pur.
 *
 * Un lien retiré puis refait reprend la même fiche (pas de doublon à la fusion). Pour ne pas perdre ses cycles
 * précédents, la fiche garde :
 * - le cycle EN COURS dans `creeLe` (marquage) et `supprimeLe` (retrait éventuel), comme avant ;
 * - les cycles PASSÉS dans `evenements` (facultatif), recopiés au moment où le lien est refait (`reprendre`).
 *
 * Pourquoi des événements isolés plutôt que des périodes `{ du, au }` : à la fusion, la fiche la plus récente
 * l'emporte, mais ses événements sont UNIS à ceux de l'autre appareil (`fusionnerLiens`). Une union d'ensembles
 * d'événements est commutative et idempotente, alors que deux périodes qui commencent au même marquage et finissent
 * à deux retraits différents (un sur chaque appareil) n'auraient pas de fusion naturelle.
 */
import type { EvenementLien, Modifiable, Via } from '../db/types'

export interface Lien extends Modifiable {
  via?: Via
  evenements?: EvenementLien[]
}

const instant = (iso: string): number => Date.parse(iso)

const cle = (e: EvenementLien): string => `${instant(e.le)}|${e.type}`

/** Ordre chronologique ; à la même date, le marquage avant le retrait. */
const chrono = (a: EvenementLien, b: EvenementLien): number =>
  instant(a.le) - instant(b.le) || (a.type === b.type ? 0 : a.type === 'fait' ? -1 : 1)

const avecVia = (type: EvenementLien['type'], le: string, via?: Via): EvenementLien =>
  via && via !== 'saisie' ? { type, le, via } : { type, le }

/** Événements du cycle en cours : le marquage (`creeLe`) et, s'il y a lieu, le retrait (`supprimeLe`). */
export function evenementsCourants(l: Lien): EvenementLien[] {
  const e = [avecVia('fait', l.creeLe, l.via)]
  if (l.supprimeLe) e.push({ type: 'retire', le: l.supprimeLe })
  return e
}

/**
 * Sans doublon (même type, même instant) et triés. À clé égale, garde de façon déterministe celui qui a un `via`
 * (le plus grand par ordre alphabétique) : le résultat ne dépend pas de l'ordre d'arrivée.
 */
function normaliser(evenements: Iterable<EvenementLien>): EvenementLien[] {
  const parCle = new Map<string, EvenementLien>()
  for (const e of evenements) {
    const k = cle(e)
    const deja = parCle.get(k)
    if (!deja || (e.via ?? '') > (deja.via ?? '')) parCle.set(k, avecVia(e.type, e.le, e.via))
  }
  return [...parCle.values()].sort(chrono)
}

/** Tous les marquages et retraits du lien, cycles passés compris, dans l'ordre chronologique. */
export function evenementsDuLien(l: Lien): EvenementLien[] {
  return normaliser([...(l.evenements ?? []), ...evenementsCourants(l)])
}

/** `evenements` de la fiche d'un lien refait : ses cycles passés plus celui qui se termine. */
export function evenementsApresReprise(ancien: Lien): EvenementLien[] {
  return normaliser([...(ancien.evenements ?? []), ...evenementsCourants(ancien)])
}

/** `fiche` avec `evenements` (champ retiré s'il est vide, pour ne rien changer aux fiches sans historique). */
function avecEvenements<T extends Lien>(fiche: T, evenements: EvenementLien[]): T {
  const { evenements: _ancien, ...reste } = fiche
  return (evenements.length ? { ...reste, evenements } : reste) as T
}

/**
 * Fusion de deux versions d'un même lien (même id) : `gagnant` (la plus récente) donne l'état en cours, et ses
 * cycles passés deviennent l'union de ceux des deux fiches, plus le cycle en cours du perdant, moins les événements
 * du cycle en cours du gagnant (déjà dans `creeLe` / `supprimeLe`). Même résultat quel que soit l'appareil qui
 * importe : aucun cycle n'est perdu.
 */
export function fusionnerLiens<T extends Lien>(gagnant: T, perdant: T): T {
  const courants = new Set(evenementsCourants(gagnant).map(cle))
  const tous = normaliser([
    ...(gagnant.evenements ?? []),
    ...(perdant.evenements ?? []),
    ...evenementsCourants(perdant),
  ]).filter((e) => !courants.has(cle(e)))
  return avecEvenements(gagnant, tous)
}

/** Vrai si les deux fiches ont les mêmes cycles passés (pour n'écrire que ce qui change à la fusion). */
export function memesEvenements(a: Lien, b: Lien): boolean {
  const x = normaliser(a.evenements ?? [])
  const y = normaliser(b.evenements ?? [])
  return x.length === y.length && x.every((e, i) => cle(e) === cle(y[i]) && e.via === y[i].via)
}
