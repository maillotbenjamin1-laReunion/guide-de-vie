import { Ecran } from '../../ui/Ecran'
import { useNavigation } from '../../ui/Navigation'

/** État vide propre pour les écrans des étapes suivantes. */
export function Bientot({ titre, texte }: { titre: string; texte: string }) {
  return (
    <Ecran titre={titre}>
      <div className="note">
        <strong>Bientôt.</strong> {texte}
      </div>
    </Ecran>
  )
}

/** Élément supprimé ou lien périmé : un chemin de sortie évident (Design, phase 2). */
export function Introuvable() {
  const { aller } = useNavigation()
  return (
    <Ecran titre="Introuvable">
      <p>Cet élément n'existe plus.</p>
      <button type="button" className="btn btn-principal btn-plein" onClick={() => aller('/')}>
        Revenir à l'Accueil
      </button>
    </Ecran>
  )
}
