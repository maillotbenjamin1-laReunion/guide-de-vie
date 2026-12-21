import { fmtJourAnnee } from '../../domain/dates'
import type { EntreeScience as Entree } from '../../domain/historique'
import { libelleOrigine } from '../../domain/science'
import { titreScience } from './libellesHistorique'
import { guillemets } from '../../ui/texte'

/**
 * Entrée d'historique « Ce qu'en dit la science » (CA-S2). `avecReponse` : la vue question rappelle la réponse
 * évaluée.
 */
export function EntreeScience({ e, avecReponse = false }: { e: Entree; avecReponse?: boolean }) {
  return (
    <li>
      <p className="petit">
        <strong>{fmtJourAnnee(e.date)}</strong> · {titreScience(e)}
        <span className="doux"> ({libelleOrigine(e.origine)})</span>
      </p>
      {avecReponse && <p className="petit texte-libre">{guillemets(e.texte)}</p>}
    </li>
  )
}
