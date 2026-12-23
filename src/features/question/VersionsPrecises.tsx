import { useState } from 'react'
import { indexDe } from '../../domain/index'
import { useDonnees } from '../../ui/Donnees'
import { EtatQuestion } from '../../ui/EtatQuestion'
import { Icone } from '../../ui/Icone'
import { cheminQuestion } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { typo } from '../../ui/texte'

const VISIBLES = 5

/**
 * « Versions plus précises (N) » (F5, CA-100, DP3) : sur la question de départ gardée, ses versions plus précises
 * actives (texte + état, ouvre la question) ; 5 au plus, puis « Afficher les N autres ». Absente s'il n'y en a aucune.
 */
export function VersionsPrecises({ questionId }: { questionId: string }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const [tout, setTout] = useState(false)
  const vs = (indexDe(etat).precisionsDe.get(questionId) ?? []).filter((q) => !q.supprimeLe)
  if (!vs.length) return null
  const reste = vs.length - VISIBLES
  return (
    <section aria-labelledby="t-precises">
      <h2 id="t-precises" className="section-titre">
        Versions plus précises ({vs.length})
      </h2>
      <ul className="carte liste">
        {(tout ? vs : vs.slice(0, VISIBLES)).map((q) => (
          <li key={q.id}>
            <button type="button" className="carte-q" onClick={() => aller(cheminQuestion(q.id))}>
              <span className="corps">
                <span className="lq texte-libre">{typo(q.texte)}</span>
                <span>
                  <EtatQuestion etat={etat} questionId={q.id} />
                </span>
              </span>
              <Icone nom="droite" />
            </button>
          </li>
        ))}
      </ul>
      {reste > 0 && !tout && (
        <button type="button" className="btn-texte" onClick={() => setTout(true)}>
          {reste > 1 ? `Afficher les ${reste} autres` : 'Afficher l’autre'}
        </button>
      )}
    </section>
  )
}
