import type { Cible } from '../../domain/approfondir/prompt'
import { useOuvrirApprofondir } from './ouvrir'

/**
 * « Approfondir » (en-tête de la vue question et de la vue réponse, CA-40) : prépare la session (étape 1, tout coché,
 * fil vert non inclus) et ouvre l'écran, par `useOuvrirApprofondir` (session sur la même cible reprise, session en
 * cours sur une autre cible jamais remplacée sans le demander).
 */
export function BoutonApprofondir({ cible }: { cible: Cible }) {
  const { ouvrir, feuille } = useOuvrirApprofondir()
  return (
    <>
      <button type="button" className="btn btn-approfondir" onClick={() => ouvrir(cible)}>
        Approfondir
      </button>
      {feuille}
    </>
  )
}
