import { flushSync } from 'react-dom'
import { ONGLETS } from '../navigation'
import { Icone } from './Icone'
import { useNavigation } from './Navigation'

/**
 * Barre d'onglets du bas (Design D4) : l'onglet actif revient à sa racine.
 * Chercher : l'écran est affiché et le champ reçoit le focus **pendant** le toucher (`flushSync`), sinon iOS
 * n'ouvre pas le clavier (un focus donné hors d'un geste de l'utilisateur n'ouvre pas le clavier).
 */
export function Onglets() {
  const nav = useNavigation()
  // Approfondir : plein écran avec retour, sans onglets (Design D2).
  if (nav.chemin === '/approfondir') return null
  return (
    <nav className="onglets" aria-label="Navigation principale">
      {ONGLETS.map((o) => (
        <button
          key={o.id}
          type="button"
          className="onglet"
          data-o={o.id}
          aria-current={nav.onglet === o.id ? 'page' : undefined}
          onClick={() => {
            if (o.id !== 'chercher') return nav.allerOnglet(o.id)
            flushSync(() => nav.allerOnglet(o.id))
            document.getElementById('recherche')?.focus({ preventScroll: true })
          }}
        >
          <Icone nom={o.id} />
          <span>{o.libelle}</span>
        </button>
      ))}
    </nav>
  )
}
