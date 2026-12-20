import { useEffect, useMemo, useRef, useState } from 'react'

export interface Verrou {
  /** `false` si une action est déjà en cours (2e tap) : ne rien faire. */
  prendre(): boolean
  /** Tout de suite : après une erreur ou une annulation (on reste sur place, on peut réessayer). */
  relacher(): void
  /**
   * Après le prochain affichage : pour un écran qui RESTE monté après le succès. Un 2e tap traité avant ce rendu
   * verrait encore l'ancien bouton et l'ancien état (et réécrirait) ; après lui, il voit le nouvel état.
   */
  relacherApresAffichage(): void
}

/**
 * Verrou contre le double tap sur une action qui écrit. Sur une feuille qui se ferme après le succès, ne pas
 * relâcher (la feuille est démontée) ; sur un écran qui reste, `relacherApresAffichage()`. Ne jamais relâcher dans
 * un `finally` : c'est ce qui laissait passer le 2e tap entre la fin de l'écriture et le nouvel affichage.
 */
export function useVerrou(): Verrou {
  const pris = useRef(false)
  const [tours, setTours] = useState(0)
  useEffect(() => {
    pris.current = false
  }, [tours])
  return useMemo(
    () => ({
      prendre() {
        if (pris.current) return false
        pris.current = true
        return true
      },
      relacher() {
        pris.current = false
      },
      relacherApresAffichage() {
        setTours((n) => n + 1)
      },
    }),
    [],
  )
}
