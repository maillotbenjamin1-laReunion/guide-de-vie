/**
 * Questions repliées dans le fil vert (CA-31 « Tout déplier / Tout replier »).
 * Un mode par défaut (tout déplié, ou tout replié après « Tout replier ») et les exceptions, question par question :
 * une question ajoutée plus tard suit le dernier « Tout … » choisi.
 * Conservé pendant la session : partagé entre le fil vert et ses branches, gardé dans `sessionStorage`
 * (survit à un rechargement, oublié à la fermeture de l'appli).
 */
import { useSyncExternalStore } from 'react'
import { texteDeSession } from '../../ui/session'

export interface Replis {
  defaut: 'deplie' | 'replie'
  /** Questions dans l'état inverse du mode par défaut. */
  exceptions: ReadonlySet<string>
}

export const TOUT_DEPLIE: Replis = { defaut: 'deplie', exceptions: new Set() }
export const TOUT_REPLIE: Replis = { defaut: 'replie', exceptions: new Set() }

export const estReplie = (r: Replis, questionId: string): boolean => (r.defaut === 'replie') !== r.exceptions.has(questionId)

/** Déplie une question repliée, replie une question dépliée. */
export function basculerRepli(r: Replis, questionId: string): Replis {
  const exceptions = new Set(r.exceptions)
  if (exceptions.has(questionId)) exceptions.delete(questionId)
  else exceptions.add(questionId)
  return { defaut: r.defaut, exceptions }
}

export const serialiser = (r: Replis): string =>
  r.defaut === 'deplie' && r.exceptions.size === 0 ? '' : JSON.stringify({ d: r.defaut, e: [...r.exceptions] })

/** Relit un état sérialisé ; tout texte illisible donne « tout déplié ». */
export function lire(texte: string): Replis {
  if (!texte) return TOUT_DEPLIE
  try {
    const v: unknown = JSON.parse(texte)
    if (typeof v !== 'object' || v === null) return TOUT_DEPLIE
    const { d, e } = v as { d?: unknown; e?: unknown }
    if ((d !== 'deplie' && d !== 'replie') || !Array.isArray(e)) return TOUT_DEPLIE
    return { defaut: d, exceptions: new Set(e.filter((x): x is string => typeof x === 'string')) }
  } catch {
    return TOUT_DEPLIE
  }
}

const session = texteDeSession('guide-de-vie:fil-vert-replis')
let courant: Replis | null = null
const abonnes = new Set<() => void>()

function lireCourant(): Replis {
  courant ??= lire(session.lire())
  return courant
}

function changer(r: Replis): void {
  courant = r
  session.ecrire(serialiser(r))
  for (const f of abonnes) f()
}

function abonner(f: () => void): () => void {
  abonnes.add(f)
  return () => abonnes.delete(f)
}

/** Pour les tests : oublie l'état en mémoire (il sera relu dans `sessionStorage`). */
export function oublierReplis(): void {
  courant = null
}

export function useReplis() {
  const replis = useSyncExternalStore(abonner, lireCourant, lireCourant)
  return {
    replis,
    basculer: (questionId: string) => changer(basculerRepli(lireCourant(), questionId)),
    toutDeplier: () => changer(TOUT_DEPLIE),
    toutReplier: () => changer(TOUT_REPLIE),
  }
}
