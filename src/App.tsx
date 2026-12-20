import { Component, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Router } from 'wouter'
import { useHashLocation } from 'wouter/use-hash-location'
import { useEtat } from './db/etat'
import { causeProbable, ouvrirEtPreparer } from './db/ouvrir'
import { demanderStockagePersistant } from './db/stockage'
import { RepriseAuDemarrage } from './features/approfondir/Reprise'
import { FournisseurControle } from './features/contradictions/Controle'
import { ErreurDonnees } from './features/demarrage/ErreurDonnees'
import { Routes } from './routes'
import { Chargement } from './ui/Chargement'
import { FournisseurEtat } from './ui/Donnees'
import { FournisseurNavigation } from './ui/Navigation'
import { Onglets } from './ui/Onglets'
import { estInstallee } from './ui/plateforme'
import { FournisseurToast } from './ui/Toast'

/** Erreur de lecture pendant l'usage (base fermée, quota…) : même écran qu'au démarrage. */
class GardeDonnees extends Component<{ children: ReactNode }, { erreur: unknown }> {
  state: { erreur: unknown } = { erreur: null }
  static getDerivedStateFromError(erreur: unknown) {
    return { erreur }
  }
  render() {
    if (this.state.erreur)
      return <ErreurDonnees cause={causeProbable(this.state.erreur)} onReessayer={() => window.location.reload()} />
    return this.props.children
  }
}

function Coquille() {
  const instantane = useEtat()
  if (!instantane) return <Chargement />
  return (
    <FournisseurEtat instantane={instantane}>
      {/* Simulation avant écriture + alerte de contradiction (CA-37), partagée par tous les écrans. */}
      <FournisseurControle>
        {/* Session Approfondir restée ouverte (iOS a fermé l'appli pendant Safari) : on la reprend (CA-42). */}
        <RepriseAuDemarrage />
        <div className="vue" id="vue">
          <Routes />
          <Onglets />
        </div>
        <div id="feuilles" />
      </FournisseurControle>
    </FournisseurEtat>
  )
}

type Ouverture = { statut: 'en-cours' } | { statut: 'ok' } | { statut: 'erreur'; cause: string }

export function App({ ouvrir = ouvrirEtPreparer }: { ouvrir?: () => Promise<void> }) {
  const [ouverture, setOuverture] = useState<Ouverture>({ statut: 'en-cours' })

  const lancer = useCallback(() => {
    ouvrir().then(
      () => setOuverture({ statut: 'ok' }),
      (err: unknown) => setOuverture({ statut: 'erreur', cause: causeProbable(err) }),
    )
  }, [ouvrir])

  useEffect(lancer, [lancer])

  // CA-12 : une fois la base ouverte, demander le stockage persistant (sans bloquer le démarrage).
  const ouverte = ouverture.statut === 'ok'
  useEffect(() => {
    if (ouverte) void demanderStockagePersistant({ installee: estInstallee() })
  }, [ouverte])

  const reessayer = () => {
    setOuverture({ statut: 'en-cours' })
    lancer()
  }

  return (
    <div className="app">
      {ouverture.statut === 'erreur' ? (
        <ErreurDonnees cause={ouverture.cause} onReessayer={reessayer} />
      ) : ouverture.statut === 'en-cours' ? (
        <Chargement />
      ) : (
        <GardeDonnees>
          <Router hook={useHashLocation}>
            <FournisseurToast>
              <FournisseurNavigation>
                <Coquille />
              </FournisseurNavigation>
            </FournisseurToast>
          </Router>
        </GardeDonnees>
      )}
    </div>
  )
}
