import { useId } from 'react'
import type { Etat } from '../../domain/etat'
import { motResume, resumeFilVert, texteLigneResume } from '../../domain/science'
import { GlypheScience } from '../../ui/IndicateurScience'

/**
 * Résumé « Ta vérité » en haut du fil vert (CA-S8, Design D9.6 ; en haut depuis la décision de B du 2026-12-21) : une ligne par niveau présent, dans l'ordre de
 * l'échelle, glyphe compact + mot accordé + nombre aligné à droite. Non interactif au MVP. Absent si le fil vert
 * n'a aucune réponse.
 */
export function TaVerite({ etat }: { etat: Etat }) {
  const id = useId()
  const { total, lignes } = resumeFilVert(etat)
  if (total === 0) return null
  return (
    <section className="carte carte-pad ta-verite" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="section-titre">
        Ta vérité
      </h2>
      <p className="petit doux">
        Ce qu'en dit la science sur tes {total} réponse{total > 1 ? 's' : ''} du fil vert
      </p>
      <ul className="tv-lignes">
        {lignes.map((l) => (
          <li key={l.niveau} className={`tv-ligne sc-${l.niveau}`}>
            <span className="tv-glyphe" aria-hidden="true">
              <GlypheScience niveau={l.niveau} compact />
            </span>
            <span className="tv-mot" aria-hidden="true">
              {motResume(l.niveau, l.nombre)}
            </span>
            <span className="tv-n" aria-hidden="true">
              {l.nombre}
            </span>
            <span className="sr">{texteLigneResume(l)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
