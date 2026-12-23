import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import {
  basculer,
  navInitiale,
  pileCourante,
  precedent,
  racineDe,
  remplacerSommet,
  retirerDessous,
  sommet,
  suivre,
  type Mouvement,
  type Nav,
  type Onglet,
} from '../navigation'

interface ContexteNav {
  chemin: string
  onglet: Onglet
  mouvement: Mouvement
  /** Écran précédent dans la pile de l'onglet (pour le bouton retour). */
  precedent: string | undefined
  /** Pile d'écrans de l'onglet courant, de sa racine à l'écran affiché (fil d'Ariane). */
  pile: readonly string[]
  aller: (chemin: string) => void
  /** Remplace l'écran affiché (pas d'écran de plus dans la pile, ni dans l'historique du navigateur). */
  remplacer: (chemin: string) => void
  retour: () => void
  /** Remonte de `n` écrans d'un coup (F5 : question de départ remplacée, son écran est sauté). */
  retourDe: (n: number) => void
  /**
   * Retire de la pile un écran situé sous l'écran affiché, sans changer l'URL (F5 : question de départ remplacée après
   * « Revoir »). Mise à jour fonctionnelle : correcte même si une navigation vient d'avoir lieu.
   */
  retirer: (chemin: string) => void
  allerOnglet: (o: Onglet) => void
  /** Positions de défilement mémorisées par onglet + écran. */
  positions: Map<string, number>
}

const Contexte = createContext<ContexteNav | null>(null)

export function FournisseurNavigation({ children }: { children: ReactNode }) {
  const [chemin, naviguer] = useLocation()
  const [nav, setNav] = useState<Nav>(() => navInitiale(chemin))
  const [cheminSuivi, setCheminSuivi] = useState(chemin)
  const [positions] = useState(() => new Map<string, number>())

  // Synchronise la pile avec l'URL (y compris bouton « précédent » du navigateur).
  let navCourante = nav
  if (cheminSuivi !== chemin) {
    navCourante = suivre(nav, chemin)
    setCheminSuivi(chemin)
    setNav(navCourante)
  }

  const aller = useCallback((c: string) => naviguer(c), [naviguer])
  const retourDe = useCallback(
    (n: number) => {
      const p = pileCourante(navCourante)
      naviguer(p[p.length - 1 - n] ?? racineDe(navCourante.onglet), { replace: true })
    },
    [naviguer, navCourante],
  )
  const retour = useCallback(() => retourDe(1), [retourDe])
  const remplacer = useCallback(
    (c: string) => {
      setNav(remplacerSommet(navCourante, c))
      naviguer(c, { replace: true })
    },
    [naviguer, navCourante],
  )
  const retirer = useCallback((c: string) => setNav((n) => retirerDessous(n, c)), [])
  const allerOnglet = useCallback(
    (o: Onglet) => {
      const n = basculer(navCourante, o)
      setNav(n)
      // L'URL suit ; `suivre` ne changera rien puisqu'elle vaudra le sommet de la pile.
      naviguer(sommet(n))
    },
    [naviguer, navCourante],
  )

  const valeur = useMemo<ContexteNav>(
    () => ({
      chemin,
      onglet: navCourante.onglet,
      mouvement: navCourante.mouvement,
      precedent: precedent(navCourante),
      pile: pileCourante(navCourante),
      aller,
      remplacer,
      retour,
      retourDe,
      retirer,
      allerOnglet,
      positions,
    }),
    [chemin, navCourante, aller, remplacer, retour, retourDe, retirer, allerOnglet, positions],
  )
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>
}

export function useNavigation(): ContexteNav {
  const c = useContext(Contexte)
  if (!c) throw new Error('useNavigation doit être utilisé dans <FournisseurNavigation>')
  return c
}
