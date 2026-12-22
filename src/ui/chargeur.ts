import { useEffect } from 'react'

/**
 * Module chargé à la demande (chunk paresseux) qu'on peut aussi PRÉcharger : une fois résolu, `module()` le rend
 * synchrone, ce qui permet d'afficher son contenu dans le même rendu que le geste qui l'ouvre (focus d'un champ
 * dans le geste : clavier iOS). Un échec n'est pas retenu : `charger()` réessaie au prochain appel.
 */
export interface Chargeur<M> {
  /** Le module s'il est déjà chargé. */
  module(): M | null
  charger(): Promise<M>
}

export function creerChargeur<M>(importer: () => Promise<M>): Chargeur<M> {
  let pret: M | null = null
  let enCours: Promise<M> | null = null
  return {
    module: () => pret,
    charger() {
      if (pret) return Promise.resolve(pret)
      enCours ??= importer().then(
        (m) => (pret = m),
        (e: unknown) => {
          enCours = null
          throw e
        },
      )
      return enCours
    },
  }
}

/**
 * Précharge discrètement un chunk paresseux (300 ms après l'affichage, si `actif`) : au toucher, l'écran s'affiche en
 * général dans le même rendu. Un échec est ignoré (réessayé à l'ouverture).
 */
export function usePrechargement<M>(chargeur: Chargeur<M>, actif = true): void {
  useEffect(() => {
    if (!actif || chargeur.module()) return
    const t = setTimeout(() => {
      chargeur.charger().catch(() => {})
    }, 300)
    return () => clearTimeout(t)
  }, [chargeur, actif])
}
