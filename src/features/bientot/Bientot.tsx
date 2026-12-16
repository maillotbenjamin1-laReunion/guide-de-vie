import { Ecran } from '../../ui/Ecran'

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

export function Introuvable() {
  return (
    <Ecran titre="Introuvable">
      <p>Cet élément n'existe plus.</p>
    </Ecran>
  )
}
