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
