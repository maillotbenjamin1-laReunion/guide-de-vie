import { ONGLETS } from '../navigation'
import { Icone } from './Icone'
import { useNavigation } from './Navigation'

/** Barre d'onglets du bas (Design D4) : l'onglet actif revient à sa racine. */
export function Onglets() {
  const nav = useNavigation()
  return (
    <nav className="onglets" aria-label="Navigation principale">
      {ONGLETS.map((o) => (
        <button
          key={o.id}
          type="button"
          className="onglet"
          data-o={o.id}
          aria-current={nav.onglet === o.id ? 'page' : undefined}
          onClick={() => nav.allerOnglet(o.id)}
        >
          <Icone nom={o.id} />
          <span>{o.libelle}</span>
        </button>
      ))}
    </nav>
  )
}
