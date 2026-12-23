import { surUneLigne, typo } from './texte'

/**
 * « Pourquoi, selon l'IA : <explication> » d'un lien « contredit » (F6, CA-104, Design DF3) : même rendu partout
 * (écran Contradictions, vue réponse, alerte CA-37, cartes 3/3 d'Approfondir), texte brut sur une ligne, jamais
 * coupé, hors de tout bouton. Rien sans explication (lien marqué à la main ou d'avant F6).
 */
export function PourquoiIA({ texte }: { texte?: string }) {
  const t = texte ? surUneLigne(texte) : ''
  if (!t) return null
  return (
    <p className="contra-pourquoi">
      <strong>{typo("Pourquoi, selon l'IA :")}</strong> {typo(t)}
    </p>
  )
}
