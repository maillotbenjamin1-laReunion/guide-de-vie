import { useEffect, useRef } from 'react'
import { Icone } from '../../ui/Icone'

/**
 * Écran plein quand IndexedDB est inaccessible (Design D5).
 * Ne jamais afficher l'Accueil vide dans ce cas : B croirait ses données perdues.
 */
export function ErreurDonnees({ cause, onReessayer }: { cause: string; onReessayer: () => void }) {
  const titre = useRef<HTMLHeadingElement>(null)
  useEffect(() => titre.current?.focus(), [])
  return (
    <main className="plein-ecran">
      <div className="erreur-titre">
        <Icone nom="alerte" />
        <h1 ref={titre} tabIndex={-1}>
          Impossible d'ouvrir tes données sur cet appareil
        </h1>
      </div>
      <p>{cause}</p>
      <p className="doux petit">Tant que ce message s'affiche, rien n'est enregistré ni effacé.</p>
      <button type="button" className="btn btn-principal btn-plein" onClick={onReessayer}>
        Réessayer
      </button>
    </main>
  )
}
