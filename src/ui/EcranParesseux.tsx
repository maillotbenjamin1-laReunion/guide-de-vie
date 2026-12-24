import { useEffect, useState, type ReactNode } from 'react'
import { Chargement } from './Chargement'
import type { Chargeur } from './chargeur'
import { Ecran } from './Ecran'

interface Props<M> {
  chargeur: Chargeur<M>
  /** Titre de l'écran pendant le chargement ou en cas d'échec (l'en-tête et son retour restent utilisables). */
  titre: string
  children: (module: M) => ReactNode
}

/**
 * Écran dont le contenu est un chunk paresseux (Design DT10) : rendu synchrone s'il est déjà chargé ; sinon rien
 * pendant 300 ms puis « Chargement… » ; en cas d'échec (chunk absent après une mise à jour, hors ligne sans service
 * worker) « Impossible d'afficher cet écran. » + « Réessayer ». Jamais d'écran blanc. Contrairement à `React.lazy`,
 * un échec n'est pas retenu : « Réessayer » relance vraiment le chargement.
 */
export function EcranParesseux<M>({ chargeur, titre, children }: Props<M>) {
  const [module, setModule] = useState<M | null>(chargeur.module)
  const [echec, setEchec] = useState(false)

  useEffect(() => {
    if (module || echec) return
    let actif = true
    chargeur.charger().then(
      (m) => actif && setModule(() => m),
      () => actif && setEchec(true),
    )
    return () => {
      actif = false
    }
  }, [chargeur, module, echec])

  if (module) return <>{children(module)}</>
  return (
    <Ecran titre={titre} garderDefilement>
      {echec ? (
        <div className="erreur-chargement" role="alert">
          <p>Impossible d'afficher cet écran.</p>
          <button type="button" className="btn" onClick={() => setEchec(false)}>
            Réessayer
          </button>
        </div>
      ) : (
        <Chargement />
      )}
    </Ecran>
  )
}
