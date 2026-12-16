/**
 * Enregistre le service worker (build de production uniquement, voir main.tsx).
 * Importé dynamiquement : le module virtuel n'existe qu'avec vite-plugin-pwa.
 */
import { registerSW } from 'virtual:pwa-register'
import { miseAJour } from './etatMaj'
import { surveillerMisesAJour } from './surveillance'

export function enregistrerServiceWorker(): void {
  const appliquer = registerSW({
    onNeedRefresh: () => miseAJour.signalerPrete(),
    // Remplace le rechargement automatique de vite-plugin-pwa : on ne recharge que sur le geste de B.
    onNeedReload: () => miseAJour.signalerNouvelleVersionActive(),
    onRegisteredSW: (_url, r) => {
      if (r) surveillerMisesAJour(r)
    },
    onRegisterError: (e: unknown) => {
      // Sans service worker l'appli marche quand même (en ligne) ; rien à montrer.
      console.warn('Service worker non enregistré', e)
    },
  })
  miseAJour.brancher(() => void appliquer(true))
}
