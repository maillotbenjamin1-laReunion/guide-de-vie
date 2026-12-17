import { segmenter } from '../domain/recherche'

/**
 * Texte avec les mots trouvés surlignés (`<mark>`, Design D6-2), sans `innerHTML` :
 * le texte reste du texte, quel qu'il soit (importé, collé).
 */
export function Surligne({ texte, termes }: { texte: string; termes: readonly string[] }) {
  return (
    <>
      {segmenter(texte, termes).map((s, i) => (s.trouve ? <mark key={i}>{s.texte}</mark> : s.texte))}
    </>
  )
}
