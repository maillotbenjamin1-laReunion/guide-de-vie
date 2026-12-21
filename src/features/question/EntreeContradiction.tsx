import { fmtJourAnnee } from '../../domain/dates'
import type { EntreeContradiction as Entree } from '../../domain/historique'
import { VIA } from './libellesHistorique'
import { guillemets } from '../../ui/texte'

/**
 * Entrée d'historique « contradiction marquée / retirée » (CA-30). `avecReponse` : la vue question rappelle
 * aussi laquelle de ses réponses est concernée.
 */
export function EntreeContradiction({ e, avecReponse = false }: { e: Entree; avecReponse?: boolean }) {
  const via = e.via && VIA[e.via]
  return (
    <li>
      <p className="petit">
        <strong>{fmtJourAnnee(e.date)}</strong> · {e.type === 'contradiction' ? 'contradiction marquée' : 'contradiction retirée'}
        {via && <span className="doux"> ({via})</span>}
      </p>
      <p className="petit texte-libre">
        {avecReponse && <>{guillemets(e.texte)} </>}
        {avecReponse ? 'contredit' : 'Contredit'} {guillemets(e.autreTexte)}
      </p>
    </li>
  )
}
