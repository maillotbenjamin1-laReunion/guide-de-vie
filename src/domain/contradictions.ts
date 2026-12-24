/**
 * Contradictions (SPEC §4 « Contradictions », CA-36 à CA-39). Pur.
 *
 * Un lien « contredit » relie deux réponses, sans sens (id déterministe `a~b` trié) : il s'affiche des deux côtés.
 * Il porte sur les RÉPONSES, pas sur leur texte ni leur rang :
 * - réponse **modifiée** : le lien reste (il s'affiche avec le texte courant) ;
 * - réponse **écartée** ou sortie du fil vert : le lien reste, mais n'est plus « actif » (listé « hors fil vert »,
 *   sans alerte, CA-39) ; il redevient actif si elle revient dans le fil vert ;
 * - réponse (ou sa question) **supprimée** : rien n'est écrit, le lien reste en base (sauvegardes, fusion) mais
 *   n'est plus affiché ni compté nulle part, comme toute référence orpheline (SPEC §4 « Format d'export »).
 * Seul « Ce n'est plus une contradiction » le retire (suppression logique datée).
 *
 * Active = les deux réponses sont dans le fil vert. Une action susceptible d'en rendre une active est simulée
 * (`nouvellesApres`) avant d'écrire : si la liste n'est pas vide, l'alerte de CA-37 s'affiche.
 */
import type { Contradiction } from '../db/types'
import { reponseVivante } from './arbre'
import { n1 } from './classement'
import { appliquer, type Ecritures, type Etat } from './etat'
import { reponsesFilVert } from './filVert'

/** Le lien est-il affichable : non retiré, entre deux réponses différentes, toutes deux vivantes ? */
const vivante = (etat: Etat, c: Contradiction): boolean =>
  !c.supprimeLe && c.a !== c.b && reponseVivante(etat, c.a) && reponseVivante(etat, c.b)

/** L'autre réponse d'un lien. */
export const autreReponse = (c: Contradiction, reponseId: string): string => (c.a === reponseId ? c.b : c.a)

interface IndexContradictions {
  actives: readonly Contradiction[]
  /** Liens vivants dont au moins une réponse n'est pas dans le fil vert (F6, CA-103), même ordre. */
  horsFilVert: readonly Contradiction[]
  /** Réponse → liens vivants qui la concernent. */
  parReponse: ReadonlyMap<string, readonly Contradiction[]>
}

const cache = new WeakMap<Etat, IndexContradictions>()

/** Ordre stable : date du lien, puis id (identique sur tous les appareils après fusion). */
const parDateLien = (x: Contradiction, y: Contradiction): number =>
  Date.parse(x.creeLe) - Date.parse(y.creeLe) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)

function indexDe(etat: Etat): IndexContradictions {
  let i = cache.get(etat)
  if (!i) {
    const fv = reponsesFilVert(etat)
    const actives: Contradiction[] = []
    const horsFilVert: Contradiction[] = []
    const parReponse = new Map<string, Contradiction[]>()
    const vivantes = [...etat.contradictions.values()].filter((c) => vivante(etat, c)).sort(parDateLien)
    for (const c of vivantes) {
      if (fv.has(c.a) && fv.has(c.b)) actives.push(c)
      else horsFilVert.push(c)
      for (const r of [c.a, c.b]) {
        const l = parReponse.get(r)
        if (l) l.push(c)
        else parReponse.set(r, [c])
      }
    }
    i = { actives, horsFilVert, parReponse }
    cache.set(etat, i)
  }
  return i
}

/** Contradictions actives : les deux réponses sont dans le fil vert (bandeaux, écran Contradictions, marques). */
export const contradictionsActives = (etat: Etat): readonly Contradiction[] => indexDe(etat).actives

/** Liens « contredit » vivants hors fil vert (F6, CA-103 : section « Hors fil vert (N) » de l'écran Contradictions). */
export const contradictionsHorsFilVert = (etat: Etat): readonly Contradiction[] => indexDe(etat).horsFilVert

/** La réponse est-elle dans au moins une contradiction active (marque d'alerte) ? */
export const enContradiction = (etat: Etat, reponseId: string): boolean =>
  indexDe(etat).actives.some((c) => c.a === reponseId || c.b === reponseId)

export interface LienContredit {
  contradiction: Contradiction
  /** L'autre réponse. */
  autre: string
  /** Les deux réponses sont dans le fil vert. */
  active: boolean
}

/** Liens « contredit » vivants d'une réponse (vue réponse, CA-36 et CA-39), du plus ancien au plus récent. */
export function liensDe(etat: Etat, reponseId: string): LienContredit[] {
  const fv = reponsesFilVert(etat)
  return (indexDe(etat).parReponse.get(reponseId) ?? []).map((c) => {
    const autre = autreReponse(c, reponseId)
    return { contradiction: c, autre, active: fv.has(reponseId) && fv.has(autre) }
  })
}

/** Contradictions devenues actives entre deux états (SPEC §4 `nouvelles(avant, apres)`). */
export function nouvelles(avant: Etat, apres: Etat): Contradiction[] {
  const deja = new Set(contradictionsActives(avant).map((c) => c.id))
  return contradictionsActives(apres).filter((c) => !deja.has(c.id))
}

/** Simule des écritures : contradictions qu'elles rendraient actives (vide → on peut écrire sans alerte). */
export const nouvellesApres = (etat: Etat, ecritures: Ecritures): Contradiction[] => nouvelles(etat, appliquer(ecritures, etat))

/** Ce que l'utilisateur vient de faire, pour présenter l'alerte. */
export type Origine =
  /**
   * « Marquer une contradiction » sur cette réponse. `contradictionId` (recherche F6) : le lien à présenter en premier,
   * quand plusieurs liens partagent la même réponse.
   */
  | { type: 'lien'; reponseId: string; contradictionId?: string }
  /** Classement, rétablir, rangement… ; `questionId` : la question dont le classement a changé, s'il y en a une. */
  | { type: 'changement'; questionId?: string }

/**
 * Ordre de l'alerte : lien marqué (Approfondir, recherche F6) → la paire présentée en premier est le lien désigné
 * (`contradictionId`), sinon une de celles de la réponse marquée ; sinon l'ordre reçu.
 */
export function mettreEnTete(n: readonly Contradiction[], o: Origine | undefined): Contradiction[] {
  const l = [...n]
  if (o?.type !== 'lien') return l
  const i = o.contradictionId ? l.findIndex((c) => c.id === o.contradictionId) : l.findIndex((c) => c.a === o.reponseId || c.b === o.reponseId)
  if (i > 0) l.unshift(...l.splice(i, 1))
  return l
}

export interface PresentationAlerte {
  /** Réponse présentée en premier (celle que l'action concerne). */
  a: string
  /** Réponse déjà dans le fil vert qu'elle contredit (« Revoir » ouvre sa question). */
  b: string
  intro: string
}

export const INTRO_LIEN = 'Tu viens de marquer « contredit » sur ta n°1 :'
export const INTRO_N1 = 'Tu viens de mettre en n°1 :'
export const INTRO_ENTREE = 'Elle entre dans ton fil vert :'

/**
 * Quelle réponse présenter en premier dans l'alerte, et avec quelle phrase : celle sur laquelle on a marqué le
 * lien ; sinon celle qui vient d'entrer dans le fil vert (de préférence la n°1 de la question réordonnée).
 */
export function presenter(avant: Etat, apres: Etat, c: Contradiction, origine: Origine): PresentationAlerte {
  if (origine.type === 'lien' && (c.a === origine.reponseId || c.b === origine.reponseId))
    return { a: origine.reponseId, b: autreReponse(c, origine.reponseId), intro: INTRO_LIEN }
  const fvAvant = reponsesFilVert(avant)
  const entrees = [c.a, c.b].filter((r) => !fvAvant.has(r))
  const candidates = entrees.length ? entrees : [c.a, c.b]
  const q = origine.type === 'changement' ? origine.questionId : undefined
  const a = candidates.find((r) => q !== undefined && apres.reponses.get(r)?.questionId === q) ?? candidates[0]
  const r = apres.reponses.get(a)
  const intro = q !== undefined && r?.questionId === q && n1(apres, q) === a ? INTRO_N1 : INTRO_ENTREE
  return { a, b: autreReponse(c, a), intro }
}

/** Libellé des bandeaux (CA-38) : « 1 contradiction à trancher », « 3 contradictions à trancher ». */
export const texteBandeau = (n: number): string => `${n} contradiction${n > 1 ? 's' : ''} à trancher`
