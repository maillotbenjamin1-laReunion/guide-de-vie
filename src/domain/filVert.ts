/**
 * Fil vert : les réponses n°1, de question en question depuis les grandes questions (SPEC §4 « Fil vert :
 * algorithme », étapes 1 et 2). Pur, calculé une fois par état.
 *
 * - `placeFilVert` (étapes 1-2) : emplacement canonique, donc quelles questions et quelles réponses sont dans le fil vert.
 * - `arbreFilVert` (étape 3) : l'arbre affiché ; chaque question n'est développée qu'une fois, à son emplacement
 *   canonique, et ailleurs un renvoi « ↔ déjà développée sous … » (CA-33, CA-34).
 * - `cheminFilVert`, `questionsPlusLoin` : fil d'Ariane d'une branche et « N questions plus loin » (CA-31).
 * - `questionsOuvertes`, `estMasqueDansLArbre` : section « Encore ouvertes (N) » (CA-32).
 * - `bilanFilVert` : nombre de réponses, de « je ne sais pas » et de questions pas encore répondues (CA-35, CA-60).
 * La profondeur affichée (2 niveaux) est une affaire d'écran (`features/filvert/`), pas de ce module.
 */
import { RACINE } from '../db/types'
import { sousQuestions } from './arbre'
import { n1, sansReponse } from './classement'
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

/** Question développée à son emplacement canonique : sa n°1 (ou `null` = « Je ne sais pas encore ») et ses enfants. */
export interface NoeudDeveloppe {
  type: 'developpee'
  questionId: string
  /** Parent par lequel elle est affichée ici (= son emplacement canonique). */
  parent: string
  reponseId: string | null
  /** Sous-questions de la n°1, dans leur ordre (vide si « Je ne sais pas encore »). */
  enfants: readonly NoeudFilVert[]
}

/** Question déjà développée ailleurs (pont, ou boucle après une fusion) : simple renvoi. */
export interface NoeudRenvoi {
  type: 'renvoi'
  questionId: string
  parent: string
  /** Emplacement canonique, où elle est développée : `'racine'` ou id de la réponse n°1 parente. */
  developpeeSous: string
}

export type NoeudFilVert = NoeudDeveloppe | NoeudRenvoi

export interface ArbreFilVert {
  /** Grandes questions, dans l'ordre de l'Accueil (toutes développées). */
  racines: readonly NoeudDeveloppe[]
  /** questionId → son unique nœud développé (pour entrer dans une branche). */
  developpees: ReadonlyMap<string, NoeudDeveloppe>
}

const cacheArbre = new WeakMap<Etat, ArbreFilVert>()

/**
 * Arbre affiché du fil vert (SPEC §4, étape 3) : `noeud(q, parent)` développe `q` seulement si `parent` est son
 * emplacement canonique, sinon renvoi. Chaque question est donc développée au plus une fois : la construction se
 * termine toujours, même avec une boucle, et sa taille est linéaire (un nœud par rangement suivi).
 * Construit sans récursion (une branche peut être très profonde). Calculé une fois par état.
 */
export function arbreFilVert(etat: Etat): ArbreFilVert {
  let a = cacheArbre.get(etat)
  if (a) return a
  const { place } = placeFilVert(etat)
  const developpees = new Map<string, NoeudDeveloppe>()
  const aDevelopper: { noeud: NoeudDeveloppe; enfants: NoeudFilVert[] }[] = []

  const noeud = (q: string, parent: string): NoeudFilVert => {
    const canonique = place.get(q)
    // `developpees.has` : garde-fou si une même question revenait deux fois sous le même parent (données abîmées).
    if (canonique === undefined || canonique !== parent || developpees.has(q))
      return { type: 'renvoi', questionId: q, parent, developpeeSous: canonique ?? parent }
    const enfants: NoeudFilVert[] = []
    const n: NoeudDeveloppe = { type: 'developpee', questionId: q, parent, reponseId: n1(etat, q), enfants }
    developpees.set(q, n)
    aDevelopper.push({ noeud: n, enfants })
    return n
  }

  const racines = grandesQuestions(etat)
    .map((g) => noeud(g.question.id, RACINE))
    .filter((n): n is NoeudDeveloppe => n.type === 'developpee')
  for (let i = 0; i < aDevelopper.length; i++) {
    const { noeud: n, enfants } = aDevelopper[i]
    if (n.reponseId) for (const s of sousQuestions(etat, n.reponseId)) enfants.push(noeud(s.question.id, n.reponseId))
  }
  a = { racines, developpees }
  cacheArbre.set(etat, a)
  return a
}

/**
 * Question « encore ouverte » (décision de B, 2026-12-21) : sa n°1 est « Je ne sais pas encore ». Elle est dans le
 * fil vert (le bilan la compte) mais n'apparaît pas au fil de l'arbre : elle est regroupée dans « Encore ouvertes (N) ».
 * Un renvoi vers une question ouverte est masqué aussi (elle n'a rien à développer).
 */
export function estMasqueDansLArbre(etat: Etat, n: NoeudFilVert): boolean {
  if (n.type === 'developpee') return n.reponseId === null
  return arbreFilVert(etat).developpees.get(n.questionId)?.reponseId === null
}

/** Enfants affichés au fil de l'arbre (sans les questions ouvertes ni les renvois vers elles). */
export const enfantsAffiches = (etat: Etat, n: NoeudDeveloppe): NoeudFilVert[] =>
  n.enfants.filter((e) => !estMasqueDansLArbre(etat, e))

/**
 * « N questions plus loin » : nombre de questions différentes affichées sous ce nœud quand on entre dans sa
 * branche (développées ou en renvoi), sans compter la question elle-même ni les questions encore ouvertes (elles
 * sont dans « Encore ouvertes »).
 * Coût proportionnel à la taille de la branche ; les branches résumées à l'écran sont disjointes.
 */
export function questionsPlusLoin(noeud: NoeudFilVert, etat: Etat): number {
  if (noeud.type === 'renvoi') return 0
  const vues = new Set<string>()
  const pile: NoeudFilVert[] = enfantsAffiches(etat, noeud)
  while (pile.length) {
    const n = pile.pop()!
    if (n.questionId !== noeud.questionId) vues.add(n.questionId)
    if (n.type === 'developpee') pile.push(...enfantsAffiches(etat, n))
  }
  return vues.size
}

/**
 * Questions encore ouvertes (n°1 = « Je ne sais pas encore ») du fil vert, ou de la branche sous `depuis` (non
 * comprise), chacune une fois, dans l'ordre de l'arbre (parcours en profondeur, grandes questions dans l'ordre de
 * l'Accueil). Les deux états y figurent (`jsnp` et `pas_repondue`) : sur tout le fil vert, leur nombre est
 * `bilanFilVert(etat).jsnp + bilanFilVert(etat).pasRepondues`.
 */
export function questionsOuvertes(etat: Etat, depuis?: NoeudDeveloppe): NoeudDeveloppe[] {
  const sortie: NoeudDeveloppe[] = []
  const pile: NoeudFilVert[] = depuis ? [...depuis.enfants].reverse() : [...arbreFilVert(etat).racines].reverse()
  while (pile.length) {
    const n = pile.pop()!
    if (n.type !== 'developpee') continue
    if (n.reponseId === null) sortie.push(n)
    for (let i = n.enfants.length - 1; i >= 0; i--) pile.push(n.enfants[i])
  }
  return sortie
}

/**
 * Chemin d'une question du fil vert, de sa grande question jusqu'à elle (comprise), en remontant les
 * emplacements canoniques. Vide si la question n'est pas dans le fil vert.
 */
export function cheminFilVert(etat: Etat, questionId: string): string[] {
  const { place } = placeFilVert(etat)
  const chemin: string[] = []
  const vues = new Set<string>()
  let q: string | undefined = questionId
  while (q !== undefined && place.has(q) && !vues.has(q)) {
    vues.add(q)
    chemin.push(q)
    const parent: string = place.get(q)!
    q = parent === RACINE ? undefined : etat.reponses.get(parent)?.questionId
  }
  return chemin.reverse()
}

export interface BilanFilVert {
  /** Questions du fil vert qui ont une réponse n°1. */
  reponses: number
  /** Questions du fil vert à l'état `jsnp` : « Je ne sais pas encore » en tête, avec au moins une réponse. */
  jsnp: number
  /** Questions du fil vert sans aucune réponse (`pas_repondue`, CA-60). `jsnp + pasRepondues` = « Encore ouvertes ». */
  pasRepondues: number
}

/** Bilan du bas du fil vert (CA-35, CA-60). */
export function bilanFilVert(etat: Etat): BilanFilVert {
  const { place, reponses } = placeFilVert(etat)
  let pasRepondues = 0
  for (const q of place.keys()) if (sansReponse(etat, q)) pasRepondues++
  const ouvertes = place.size - reponses.size
  return { reponses: reponses.size, jsnp: ouvertes - pasRepondues, pasRepondues }
}
