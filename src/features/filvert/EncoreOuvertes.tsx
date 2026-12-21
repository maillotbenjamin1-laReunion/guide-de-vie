import { useId, useState } from 'react'
import { RACINE } from '../../db/types'
import type { Etat } from '../../domain/etat'
import type { NoeudDeveloppe } from '../../domain/filVert'
import { useDonnees } from '../../ui/Donnees'
import { Icone } from '../../ui/Icone'
import { cheminQuestion } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { texteDeSession } from '../../ui/session'
import { couper, guillemets, surUneLigne, typo } from '../../ui/texte'

const session = texteDeSession('guide-de-vie:fil-vert-ouvertes')

/** Où la question est rangée dans le fil vert : « Grande question » ou « sous « question parente » ». */
function lieu(etat: Etat, n: NoeudDeveloppe): string {
  if (n.parent === RACINE) return 'Grande question'
  const q = etat.reponses.get(n.parent)?.questionId
  return `Sous ${guillemets(couper(surUneLigne((q && etat.questions.get(q)?.texte) || ''), 60))}`
}

/**
 * « Encore ouvertes (N) » (décision de B, 2026-12-21 ; CA-32) : les questions du fil vert dont la n°1 est « Je ne
 * sais pas encore », regroupées en fin de liste au lieu d'apparaître au fil de l'arbre. Repliée par défaut ; ouverte
 * ou repliée, l'état reste pour la session (partagé entre le fil vert et ses branches). Rien si N = 0.
 */
export function EncoreOuvertes({ ouvertes }: { ouvertes: readonly NoeudDeveloppe[] }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const id = useId()
  const [ouvert, setOuvert] = useState(() => session.lire() === 'ouvert')
  if (!ouvertes.length) return null
  const basculer = () => {
    const v = !ouvert
    setOuvert(v)
    session.ecrire(v ? 'ouvert' : '')
  }
  return (
    <section className="fv-ouvertes" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="section-titre">
        <button type="button" className="btn-deplier" aria-expanded={ouvert} aria-controls={ouvert ? `${id}-l` : undefined} onClick={basculer}>
          <Icone nom={ouvert ? 'bas' : 'droite'} petite /> Encore ouvertes ({ouvertes.length})
        </button>
      </h2>
      {ouvert && (
        <>
          <p className="petit doux">Tu ne sais pas encore y répondre : ta réponse n°1 est « ? ».</p>
          <ul className="carte liste" id={`${id}-l`}>
            {ouvertes.map((n) => (
              <li key={n.questionId}>
                <button type="button" className="ligne-lien" onClick={() => aller(cheminQuestion(n.questionId, n.parent))}>
                  <span className="corps">
                    <span className="lq texte-libre">{typo(etat.questions.get(n.questionId)?.texte ?? '')}</span>
                    <span className="petit doux texte-libre">{lieu(etat, n)}</span>
                  </span>
                  <Icone nom="droite" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
