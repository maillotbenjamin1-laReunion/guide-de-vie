/**
 * F5 « Préciser une question » : versions plus précises acceptées dans Approfondir (SPEC F5 §4.2, CA-93 à CA-96).
 * Pur. **Chargé seulement par le chunk d'Approfondir** (jamais importé par le bundle d'entrée).
 *
 * Une version plus précise devient une question ORDINAIRE : rangée à chacun des endroits de la question de départ,
 * juste après elle (ou en bas des grandes questions si elle n'en a aucun), avec ses tags effectifs, sa situation
 * recopiée et `preciseDe` (trace d'origine, historique CA-97). Rien de nouveau pour le fil vert, l'arbre ou la fusion.
 */
import { RACINE, type Proposition, type Rattachement } from '../../db/types'
import { ajouterTag, contexteParDefaut, ErreurAction, modifieApres, nettoyerTexte, rattacher, type Contexte } from '../actions'
import { ordreSuivant, parents } from '../arbre'
import { etatReponse } from '../classement'
import { appliquer, type Ecritures, type Etat } from '../etat'
import { indexDe } from '../index'
import { parOrdre, questionActive } from '../questions'
import { texteReponse } from '../reponses'
import { tagsDeLaQuestion } from '../tags'

export const MESSAGE_DEPART_DISPARU = 'La question de départ n’existe plus.'

/**
 * Endroits actifs de la question de départ (parents `'racine'` ou réponses vivantes, racine d'abord). Vide : elle
 * n'est rangée nulle part (après une fusion) ; les versions iront alors en bas des grandes questions.
 */
export const endroitsDe = (etat: Etat, departId: string): string[] => parents(etat, departId).map((r) => r.parentId)

/** La question de départ peut-elle être remplacée (aucune réponse, écartées comprises : « Pas encore répondue ») ? */
export const peutRemplacer = (etat: Etat, departId: string): boolean =>
  !!questionActive(etat, departId) && etatReponse(etat, departId) === 'pas_repondue'

/** Rattachements actifs sous `parentId` vers des questions actives, dans l'ordre affiché. */
function freres(etat: Etat, parentId: string): Rattachement[] {
  return [...(indexDe(etat).rattachementsParParent.get(parentId) ?? [])]
    .filter((r) => !r.supprimeLe && questionActive(etat, r.questionId))
    .sort(parOrdre)
}

/**
 * Écritures des versions acceptées (`textes`, dans l'ordre des cartes) : une nouvelle question chacune, insérée juste
 * après la question de départ à chacun de ses endroits (frères renumérotés 0, 1, 2… ; seuls les rattachements dont
 * l'ordre change sont réécrits, comme `deplacerGrandeQuestion`), `via: 'approfondir'`, tags et situation repris.
 * Question de départ disparue : `ErreurAction` (rien n'est écrit).
 */
export function ecrituresPrecisions(etat: Etat, departId: string, textes: readonly string[], ctx: Contexte = contexteParDefaut): Ecritures {
  const depart = questionActive(etat, departId)
  if (!depart) throw new ErreurAction(MESSAGE_DEPART_DISPARU)
  const propres = textes.map(nettoyerTexte).filter(Boolean)
  if (!propres.length) return []
  const ecritures: Ecritures = []
  const ids: string[] = []
  for (const texte of propres) {
    const now = ctx.maintenant()
    const id = ctx.nouvelId()
    ids.push(id)
    ecritures.push({
      table: 'questions',
      fiche: {
        id,
        texte,
        creeLe: now,
        modifieLe: now,
        preciseDe: departId,
        // « Ma situation » recopiée : elle reste lisible même si la question de départ est remplacée (§3).
        ...(depart.contexte ? { contexte: depart.contexte, contexteLe: now } : {}),
      },
    })
  }
  const now = ctx.maintenant()
  const endroits = endroitsDe(etat, departId)
  if (!endroits.length) {
    let ordre = ordreSuivant(etat, RACINE)
    for (const id of ids) ecritures.push(rattacher(etat, RACINE, id, ordre++, now, 'approfondir'))
  }
  for (const parentId of endroits) {
    const liste = freres(etat, parentId)
    const i = liste.findIndex((r) => r.questionId === departId)
    const avant = liste.slice(0, i + 1)
    const apres = liste.slice(i + 1)
    avant.concat(apres).forEach((r, k) => {
      const ordre = k < avant.length ? k : k + ids.length
      if (r.ordre !== ordre) ecritures.push({ table: 'rattachements', fiche: { ...r, ordre, modifieLe: modifieApres(r.modifieLe, now) } })
    })
    ids.forEach((id, k) => ecritures.push(rattacher(etat, parentId, id, avant.length + k, now, 'approfondir')))
  }
  // Tags effectifs de la question de départ, sur chaque nouvelle question (actions existantes, simulées pas à pas).
  const tags = tagsDeLaQuestion(etat, departId)
  if (tags.length) {
    let courant = appliquer(ecritures, etat)
    for (const id of ids)
      for (const t of tags) {
        const e = ajouterTag(courant, id, { tagId: t.id }, ctx)
        courant = appliquer(e, courant)
        ecritures.push(...e)
      }
  }
  return ecritures
}

/* ---------- En-tête du groupe « Versions plus précises » (DP7), textes purs ---------- */

/** Coupe un texte à `n` caractères, sur une ligne (« … »). */
export const court = (t: string, n = 60): string => {
  const l = t.replace(/\s+/g, ' ').trim()
  return l.length > n ? l.slice(0, n - 1).trimEnd() + '…' : l
}

export interface Destination {
  /** Phrase (avec les suffixes si un seul endroit). */
  phrase: string
  /** Plusieurs endroits : la liste (« dans tes grandes questions », « sous « … » »), puis `suite`. */
  endroits?: string[]
  /** Plusieurs endroits : « Avec ses tags (…) et ta situation. » (absent sans tags ni situation). */
  suite?: string
}

/** Où iront les versions acceptées, dit une seule fois dans l'en-tête du groupe (CA-93, DP7). */
export function destination(etat: Etat, departId: string): Destination | null {
  const depart = questionActive(etat, departId)
  if (!depart) return null
  const d = `« ${court(depart.texte)} »`
  const tags = tagsDeLaQuestion(etat, departId).map((t) => t.nom)
  const situation = !!depart.contexte
  const suffixe = (tags.length ? `, avec ses tags (${tags.join(', ')})` : '') + (situation ? (tags.length ? ' et ta situation' : ', avec ta situation') : '')
  const lieu = (p: string): string => (p === RACINE ? 'dans tes grandes questions' : `sous « ${court(texteReponse(etat, p))} »`)
  const debut = 'Chacune acceptée deviendra une question, rangée'
  const endroits = endroitsDe(etat, departId)
  if (!endroits.length) return { phrase: `${debut} en bas de tes grandes questions${suffixe}.` }
  if (endroits.length === 1)
    return { phrase: `${debut} juste après ${d}${endroits[0] === RACINE ? ' ' : ', '}${lieu(endroits[0])}${suffixe}.` }
  const suite = suffixe ? `${suffixe.slice(2, 3).toUpperCase()}${suffixe.slice(3)}.` : undefined
  return { phrase: `${debut} juste après ${d} à ses ${endroits.length} endroits :`, endroits: endroits.map(lieu), ...(suite ? { suite } : {}) }
}

/**
 * Ce que l'en-tête montre à la place de la case « Garder aussi la question de départ » (CA-94) : la case, ou la
 * phrase « elle reste » si elle a des réponses, ou si une carte « autre réponse » est acceptée dans la session.
 */
export function etatCaseDepart(etat: Etat, departId: string, propositions: readonly Proposition[]): 'case' | 'aReponses' | 'recevra' {
  if (!peutRemplacer(etat, departId)) return 'aReponses'
  if (propositions.some((p) => p.type === 'reponse' && p.decision === 'acceptee')) return 'recevra'
  return 'case'
}

/** Aide de la case (suit son état) et phrases qui la remplacent (CA-94, DP7). */
export function texteCaseDepart(etatCase: 'case' | 'aReponses' | 'recevra', garder: boolean, departTexte: string): string {
  const d = `« ${court(departTexte)} »`
  if (etatCase === 'aReponses') return `${d} a des réponses : elle reste. Tu pourras la supprimer toi-même.`
  if (etatCase === 'recevra') return `${d} recevra la réponse acceptée plus bas : elle reste.`
  return garder ? `${d} reste, à côté des versions acceptées.` : `${d} sera remplacée par les versions que tu acceptes (si tu en acceptes au moins une).`
}
