import { fmtJourAnnee } from '../../domain/dates'
import type { EntreeSousQuestion as Entree } from '../../domain/historique'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { VIA } from './libellesHistorique'

/** Entrée d'historique « sous-question ajoutée / retirée » (CA-30). `sous` : texte de la réponse (vue question). */
export function EntreeSousQuestion({ e, sous }: { e: Entree; sous?: string }) {
  return (
    <li>
      <p className="petit">
        <strong>{fmtJourAnnee(e.date)}</strong> · {e.type === 'sousQuestion' ? 'sous-question ajoutée' : 'sous-question retirée'}
        {e.type === 'sousQuestion' && e.via && VIA[e.via] && <span className="doux"> ({VIA[e.via]})</span>}
      </p>
      <p className="petit texte-libre">
        {guillemets(e.texte)}{sous !== undefined && <span className="doux"> sous {guillemets(couper(surUneLigne(sous), 40))}</span>}
      </p>
    </li>
  )
}
