/**
 * Contrat de l'écriture contrôlée (CA-37) : voir `Controle.tsx` ; fichier séparé pour le rechargement à chaud de Vite (fournisseur et alerte).
 */
import { createContext, useContext } from 'react'
import type { Origine } from '../../domain/contradictions'
import type { Ecritures } from '../../domain/etat'

/**
 * Issue d'une écriture contrôlée :
 * - `ecrit` : aucune contradiction nouvelle, c'est écrit (l'appelant affiche son message) ;
 * - `averti` : aucune contradiction nouvelle, c'est écrit, et une réponse « Contredit par les preuves » entre dans le
 *   fil vert : le message de l'action, suivi de l'avertissement doux, est déjà affiché (CA-S9) ;
 * - `garde` : alerte, « Garder les deux » → écrit ;
 * - `revoir` : alerte, « Revoir » → écrit, et l'autre question est déjà ouverte (ne pas naviguer après) ;
 * - `annule` : alerte, « Annuler mon changement » (« Revenir aux paires », F6) → rien n'est écrit.
 */
export type Issue = 'ecrit' | 'averti' | 'garde' | 'revoir' | 'annule'

export interface OptionsControle {
  origine?: Origine
  /** Message de l'action, repris après « Garder les deux » / « Revoir » et devant l'avertissement doux (CA-S9). */
  message?: string
  /**
   * F6 (« Chercher avec l'IA », CA-111, I2) : alerte sans « Revoir », avec ses propres libellés (« N contradictions
   * dans ton fil vert », « Les garder… » / « Garder les deux… », « Revenir aux paires » neutre) ; le message de
   * l'action est affiché seul après « Les garder ».
   */
  sansRevoir?: boolean
}

export type Controler = (ecritures: Ecritures, options?: OptionsControle) => Promise<Issue>

export const ContexteControle = createContext<Controler | null>(null)

export const MESSAGE_GARDEE = 'Contradiction gardée : elle reste signalée'
export const MESSAGE_ANNULE = "Changement annulé : rien n'a été enregistré"

/** Écrire en contrôlant les contradictions (CA-37). */
export function useEcritureControlee(): Controler {
  const c = useContext(ContexteControle)
  if (!c) throw new Error('useEcritureControlee doit être utilisé dans <FournisseurControle>')
  return c
}
