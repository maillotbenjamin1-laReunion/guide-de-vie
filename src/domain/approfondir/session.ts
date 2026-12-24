/**
 * Session Approfondir (SPEC §4 « Session persistée ») : une seule à la fois, id `'courante'`, LOCALE (jamais
 * exportée). Écrite à chaque changement d'étape, d'option, de texte collé et de décision ; relue au démarrage pour
 * reprendre à la même étape si iOS a fermé l'appli pendant le passage par Safari (CA-42). Pur.
 */
import type { Proposition, SessionApprofondir } from '../../db/types'
import type { CibleSession, Options } from './prompt'

/**
 * Tout coché par défaut (CA-40) ; les contradictions ne comptent que si le fil vert est inclus. Ici et non dans
 * `prompt.ts` : ce module est dans le bundle d'entrée, `prompt.ts` doit rester dans le chunk d'Approfondir (F5 P1).
 * F5 (CA-91) : « des versions plus précises » n'est PAS cochée par « Approfondir » ; seule cochée en mode Préciser.
 */
export const OPTIONS_PAR_DEFAUT: Options = {
  questions: true,
  reponses: true,
  objections: true,
  contradictions: true,
  science: true,
  precisions: false,
}

/** Mode Préciser (F5, CA-98) : seule l'option « versions plus précises » est cochée. */
const OPTIONS_PRECISER: Options = {
  questions: false,
  reponses: false,
  objections: false,
  contradictions: false,
  science: false,
  precisions: true,
}

/**
 * Mode d'une session : `'preciser'` si elle a été ouverte par une entrée « … préciser avec l'IA » ; F6 :
 * `'contradictions'` pour « Chercher avec l'IA » (toujours avec la cible `CIBLE_FIL_VERT`).
 */
export type ModeApprofondir = 'approfondir' | 'preciser' | 'contradictions'
export const modeDe = (s: Pick<SessionApprofondir, 'mode'>): ModeApprofondir => s.mode ?? 'approfondir'

/** F6 : cible de « Chercher avec l'IA » (tout le fil vert, sans id). */
export const CIBLE_FIL_VERT: CibleSession = { type: 'filvert' }

export const ID_SESSION = 'courante'

/**
 * Nouvelle session à l'étape 1 : tout coché, fil vert NON inclus (CA-40). Mode Préciser (F5, I5) : seule l'option
 * « versions plus précises » cochée, et le mode gardé dans la session (en-tête et note survivent au rechargement).
 * F6 : la cible « fil vert » va avec le mode `'contradictions'` et lui seul (l'un sans l'autre est refusé).
 */
export function nouvelleSession(cible: CibleSession, maintenant: string, mode: ModeApprofondir = 'approfondir'): SessionApprofondir {
  // F6 (recherche) : aucune option, le texte copié de la recherche n'en a pas.
  if ((cible.type === 'filvert') !== (mode === 'contradictions')) throw new Error('Cible « fil vert » ⇔ mode « contradictions ».')
  return {
    id: ID_SESSION,
    cible: cible.type === 'filvert' ? { type: 'filvert' } : { type: cible.type, id: cible.id },
    etape: 1,
    ...(mode !== 'approfondir' ? { mode } : {}),
    options: { ...(mode === 'preciser' ? OPTIONS_PRECISER : mode === 'contradictions' ? { ...OPTIONS_PRECISER, precisions: false } : OPTIONS_PAR_DEFAUT) },
    inclureFilVert: false,
    texteColle: '',
    propositions: [],
    creeLe: maintenant,
    modifieLe: maintenant,
  }
}

/** Même cible ? (Deux cibles « fil vert » sont la même.) */
export const memeCible = (a: CibleSession, b: CibleSession): boolean =>
  a.type === 'filvert' || b.type === 'filvert' ? a.type === b.type : a.type === b.type && a.id === b.id

/** La session contient-elle quelque chose qu'on perdrait en l'abandonnant (texte collé, décisions) ? */
export const aDuContenu = (s: SessionApprofondir): boolean => !!s.texteColle.trim() || s.propositions.length > 0

/** Décide (ou annule la décision d') une proposition. */
export function decider(s: SessionApprofondir, id: string, decision: Proposition['decision']): SessionApprofondir {
  return { ...s, propositions: s.propositions.map((p) => (p.id === id ? { ...p, decision } : p)) }
}

/** Remplace une proposition (texte modifié, endroit changé, avis de la science modifié…). */
export function remplacer(s: SessionApprofondir, p: Proposition): SessionApprofondir {
  return { ...s, propositions: s.propositions.map((x) => (x.id === p.id ? p : x)) }
}

/** Nombre de propositions acceptées / non traitées. */
export const acceptees = (s: SessionApprofondir): number => s.propositions.filter((p) => p.decision === 'acceptee').length
export const nonTraitees = (s: SessionApprofondir): number => s.propositions.filter((p) => p.decision === null).length
