/**
 * État de la mise à jour de l'appli (CA-53), sans React ni service worker : testable.
 *
 * - `signalerPrete()` : une nouvelle version est installée et attend → bandeau « Mettre à jour ».
 * - `mettreAJour()` : geste de B → la nouvelle version prend la main puis la page se recharge.
 *   Jamais de rechargement sans ce geste (pas de perte d'une saisie en cours).
 * - `signalerNouvelleVersionActive()` : la nouvelle version a pris la main. Si c'est ce geste-ci qui
 *   l'a demandé, on recharge ; sinon (autre onglet, autre fenêtre) on ne recharge PAS : le bandeau
 *   reste et le prochain « Mettre à jour » recharge simplement.
 * - Secours : si rien ne se passe après le geste (version déjà activée ailleurs, message perdu),
 *   on recharge quand même au bout de `delaiSecours` ms. B ne reste jamais bloqué sur l'ancienne version.
 *
 * Les données (IndexedDB) ne sont jamais touchées : recharger relit simplement la base.
 */

export type EtatMaj = 'aucune' | 'prete' | 'en-cours'

export interface MiseAJour {
  lire(): EtatMaj
  abonner(ecouteur: () => void): () => void
  signalerPrete(): void
  signalerNouvelleVersionActive(): void
  mettreAJour(): void
  /** Branche l'action qui demande au service worker en attente de prendre la main. */
  brancher(appliquer: () => void): void
}

interface Dependances {
  recharger: () => void
  delaiSecours?: number
  minuterie?: (f: () => void, ms: number) => unknown
}

export function creerMiseAJour({ recharger, delaiSecours = 4000, minuterie = setTimeout }: Dependances): MiseAJour {
  let etat: EtatMaj = 'aucune'
  let demandee = false
  let dejaActive = false
  let rechargee = false
  let appliquer: () => void = () => {}
  const ecouteurs = new Set<() => void>()

  const changer = (e: EtatMaj) => {
    if (e === etat) return
    etat = e
    ecouteurs.forEach((f) => f())
  }
  const rechargerUneFois = () => {
    if (rechargee) return
    rechargee = true
    recharger()
  }

  return {
    lire: () => etat,
    abonner(f) {
      ecouteurs.add(f)
      return () => ecouteurs.delete(f)
    },
    signalerPrete() {
      if (etat === 'aucune') changer('prete')
    },
    signalerNouvelleVersionActive() {
      dejaActive = true
      if (demandee) rechargerUneFois()
      else changer('prete')
    },
    mettreAJour() {
      if (etat === 'aucune' || demandee) return
      demandee = true
      changer('en-cours')
      if (dejaActive) return rechargerUneFois()
      try {
        appliquer()
      } finally {
        minuterie(rechargerUneFois, delaiSecours)
      }
    },
    brancher(f) {
      appliquer = f
    },
  }
}

/** Instance de l'appli. */
export const miseAJour = creerMiseAJour({ recharger: () => window.location.reload() })
