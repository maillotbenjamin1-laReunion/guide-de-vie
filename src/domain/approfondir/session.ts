/**
 * Session Approfondir (SPEC §4 « Session persistée ») : une seule à la fois, id `'courante'`, LOCALE (jamais
 * exportée). Écrite à chaque changement d'étape, d'option, de texte collé et de décision ; relue au démarrage pour
 * reprendre à la même étape si iOS a fermé l'appli pendant le passage par Safari (CA-42). Pur.
 */
import type { Proposition, SessionApprofondir } from '../../db/types'
import type { Cible, Options } from './prompt'

/**
 * Tout coché par défaut (CA-40) ; les contradictions ne comptent que si le fil vert est inclus. Ici et non dans
 * `prompt.ts` : ce module est dans le bundle d'entrée, `prompt.ts` doit rester dans le chunk d'Approfondir (F5 P1).
 */
export const OPTIONS_PAR_DEFAUT: Options = { questions: true, reponses: true, objections: true, contradictions: true, science: true }

export const ID_SESSION = 'courante'

/** Nouvelle session à l'étape 1 : tout coché, fil vert NON inclus (CA-40). */
export function nouvelleSession(cible: Cible, maintenant: string): SessionApprofondir {
  return {
    id: ID_SESSION,
    cible: { type: cible.type, id: cible.id },
    etape: 1,
    options: { ...OPTIONS_PAR_DEFAUT },
    inclureFilVert: false,
    texteColle: '',
    propositions: [],
    creeLe: maintenant,
    modifieLe: maintenant,
  }
}

/** Même cible ? */
export const memeCible = (a: Cible, b: Cible): boolean => a.type === b.type && a.id === b.id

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
