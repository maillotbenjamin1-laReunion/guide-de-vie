import type { ReactNode } from 'react'
import { Icone } from './Icone'
import { couper } from './texte'

interface Props {
  /** Absent : le `h1#titre-ecran` est dans la page. */
  titre?: string
  /** Libellé complet de l'écran précédent ; absent sur la racine d'un onglet. */
  retour?: { libelle: string; onRetour: () => void }
  droite?: ReactNode
}

/** En-tête d'écran : retour à gauche, titre `h1#titre-ecran` focusable, action à droite. */
export function Entete({ titre, retour, droite }: Props) {
  return (
    <header className="entete">
      {retour && (
        <button type="button" className="btn-retour" onClick={retour.onRetour} aria-label={`Retour : ${retour.libelle}`}>
          <Icone nom="retour" />
          <span>{couper(retour.libelle, 20)}</span>
        </button>
      )}
      <div className="entete-titre">
        {titre !== undefined && (
          <h1 id="titre-ecran" tabIndex={-1}>
            {titre}
          </h1>
        )}
      </div>
      {droite}
    </header>
  )
}
