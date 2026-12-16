import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles/tokens.css'
import './styles/base.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// PWA (étape 3) : service worker seulement dans le build publié (HTTPS ou localhost).
// En HTTP sur l'IP locale, `serviceWorker` n'existe pas : l'appli marche sans.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void import('./features/maj/enregistrer').then(
    (m) => m.enregistrerServiceWorker(),
    () => {
      // Module introuvable (réseau coupé avant la mise en cache) : l'appli marche sans service worker.
    },
  )
}
