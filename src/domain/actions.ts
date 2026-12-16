/**
 * Actions utilisateur : `(Etat, paramètres) → Ecritures`, pures.
 * Les composants appellent ces fonctions puis `ecrire()` (db/ecrire.ts).
 */
import type { Idee } from '../db/types'
import type { Ecritures, Etat } from './etat'
import { nouvelId } from './ids'

/** Horloge et générateur d'ids injectables (tests). */
export interface Contexte {
  maintenant: () => string
  nouvelId: () => string
}

export const contexteParDefaut: Contexte = {
  maintenant: () => new Date().toISOString(),
  nouvelId: () => nouvelId(),
}

/** Erreur d'action avec un message affichable tel quel. */
export class ErreurAction extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ErreurAction'
  }
}

/** Texte saisi nettoyé : espaces de début et de fin retirés, fins de ligne unifiées. */
export const nettoyerTexte = (t: string): string => t.replace(/\r\n?/g, '\n').trim()

/**
 * Nouveau `modifieLe` d'une fiche modifiée : `max(maintenant, ancien + 1 ms)`.
 * Si l'horloge a reculé (réglage manuel, autre appareil en avance), la modification reste
 * strictement plus récente que la version précédente et gagne donc la fusion.
 */
export function modifieApres(ancien: string, maintenant: string): string {
  const avant = Date.parse(ancien)
  if (Number.isNaN(avant) || Date.parse(maintenant) > avant) return maintenant
  return new Date(avant + 1).toISOString()
}

function ideeActive(etat: Etat, id: string): Idee {
  const i = etat.idees.get(id)
  if (!i || i.supprimeLe) throw new ErreurAction("Cette idée n'existe plus.")
  return i
}

/* ---------- Idées (saisie express) ---------- */

export function ajouterIdee(_etat: Etat, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const t = nettoyerTexte(texte)
  if (!t) throw new ErreurAction("Écris d'abord une idée")
  const now = ctx.maintenant()
  return [{ table: 'idees', fiche: { id: ctx.nouvelId(), texte: t, creeLe: now, modifieLe: now } }]
}

export function modifierIdee(etat: Etat, id: string, texte: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const i = ideeActive(etat, id)
  const t = nettoyerTexte(texte)
  if (!t) throw new ErreurAction('À remplir.')
  if (t === i.texte) return []
  return [{ table: 'idees', fiche: { ...i, texte: t, modifieLe: modifieApres(i.modifieLe, ctx.maintenant()) } }]
}

/** Suppression logique : l'idée reste en base avec `supprimeLe`. */
export function supprimerIdee(etat: Etat, id: string, ctx: Contexte = contexteParDefaut): Ecritures {
  const i = ideeActive(etat, id)
  const now = ctx.maintenant()
  return [{ table: 'idees', fiche: { ...i, supprimeLe: now, modifieLe: modifieApres(i.modifieLe, now) } }]
}
