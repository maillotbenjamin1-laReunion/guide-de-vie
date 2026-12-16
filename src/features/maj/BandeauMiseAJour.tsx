import { useSyncExternalStore } from 'react'
import { Icone } from '../../ui/Icone'
import { miseAJour, type MiseAJour } from './etatMaj'

/**
 * CA-53 : une nouvelle version est prête → « Mettre à jour » (Design D4 : bandeau, `role="status"`).
 * Rien n'est rechargé sans ce geste.
 */
export function BandeauMiseAJour({ source = miseAJour }: { source?: MiseAJour }) {
  const etat = useSyncExternalStore(source.abonner, source.lire, source.lire)
  if (etat === 'aucune') return null
  return (
    <div className="alerte" role="status">
      <Icone nom="actualiser" />
      <p>Une nouvelle version de l'appli est prête.</p>
      <button type="button" className="btn" disabled={etat === 'en-cours'} onClick={() => source.mettreAJour()}>
        {etat === 'en-cours' ? 'Mise à jour…' : 'Mettre à jour'}
      </button>
    </div>
  )
}
