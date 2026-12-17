import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Instantane } from '../db/etat'
import { ecrituresVisibles, type Ecritures, type Etat } from '../domain/etat'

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

/** Au-delà, on n'attend plus l'affichage (lecture anormalement lente) : l'écriture, elle, est faite. */
const ATTENTE_MAX_MS = 2000

/**
 * Attendre que l'état affiché contienne des écritures déjà enregistrées.
 * `ecrire()` se termine quand la base a validé la transaction, mais l'état affiché est relu ensuite
 * (useLiveQuery, asynchrone) : fermer une feuille juste après `ecrire()` montrerait un instant l'ancien état
 * (ex. l'ancien ordre après « Réordonner »). Usage : `await ecrire(e); await attendre(e); onFermer()`.
 */
export function useAttendreEtat(): (ecritures: Ecritures) => Promise<void> {
  const etat = useDonnees()
  const courant = useRef(etat)
  const attentes = useRef(new Set<{ ecritures: Ecritures; fin: () => void }>())

  useLayoutEffect(() => {
    courant.current = etat
    for (const a of attentes.current) if (ecrituresVisibles(etat, a.ecritures)) a.fin()
  }, [etat])

  // Composant démonté : personne n'attend plus.
  useEffect(() => {
    const enCours = attentes.current
    return () => {
      for (const a of enCours) a.fin()
    }
  }, [])

  return useCallback((ecritures: Ecritures) => {
    if (ecrituresVisibles(courant.current, ecritures)) return Promise.resolve()
    return new Promise<void>((resoudre) => {
      const a = {
        ecritures,
        fin: () => {
          clearTimeout(minuterie)
          attentes.current.delete(a)
          resoudre()
        },
      }
      const minuterie = setTimeout(a.fin, ATTENTE_MAX_MS)
      attentes.current.add(a)
    })
  }, [])
}
