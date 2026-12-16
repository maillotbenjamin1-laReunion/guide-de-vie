import { createContext, useContext, type ReactNode } from 'react'
import type { Instantane } from '../db/etat'
import type { Etat } from '../domain/etat'

const Contexte = createContext<Instantane | null>(null)

export function FournisseurEtat({ instantane, children }: { instantane: Instantane; children: ReactNode }) {
  return <Contexte.Provider value={instantane}>{children}</Contexte.Provider>
}

function useInstantane(): Instantane {
  const e = useContext(Contexte)
  if (!e) throw new Error('useDonnees doit être utilisé dans <FournisseurEtat>')
  return e
}

/** État courant des données (toujours chargé : l'appli attend le premier chargement). */
export function useDonnees(): Etat {
  return useInstantane().etat
}

/** Modifications non sauvegardées au moment où cet état a été lu (même transaction que les données). */
export function useModifsDeLEtat(): number {
  return useInstantane().modifsDepuisSauvegarde
}
