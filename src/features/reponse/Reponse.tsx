import { useState } from 'react'
import { estEcartee, rang as rangDe } from '../../domain/classement'
import { fmtJourAnnee } from '../../domain/dates'
import { questionActive, questionDansFilVert } from '../../domain/questions'
import { historiqueReponse, libelleRang, type EntreeReponse } from '../../domain/historique'
import { versionCourante } from '../../domain/reponses'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { cheminQuestion } from '../../ui/libelleEcran'
import { Pastille } from '../../ui/LigneN1'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne } from '../../ui/texte'
import { Introuvable } from '../bientot/Bientot'
import { VIA } from '../question/libellesHistorique'
import { etiquetteRang } from './etiquette'
import { ModifierReponse } from './ModifierReponse'

const raisonDe = (e: { raison?: string }) => e.raison && <p className="citation texte-libre">« {e.raison} »</p>

function Entree({ e }: { e: EntreeReponse }) {
  if (e.type === 'rang' || e.type === 'ecartee' || e.type === 'retablie')
    return (
      <li>
        <p className="petit">
          <strong>{fmtJourAnnee(e.date)}</strong> ·{' '}
          {e.type === 'rang' ? libelleRang(e.avant, e.apres) : e.type === 'ecartee' ? 'écartée' : 'rétablie en dernier du classement'}
        </p>
        {raisonDe(e)}
      </li>
    )
  const via = e.via && VIA[e.via]
  if (e.type === 'ajoutee')
    return (
      <li>
        <p className="petit">
          <strong>{fmtJourAnnee(e.date)}</strong> · {e.enN1 ? 'réponse ajoutée en n°1' : 'réponse ajoutée'}
          {via && <span className="doux"> ({via})</span>}
        </p>
        <p className="petit texte-libre">« {e.texte} »</p>
      </li>
    )
  return (
    <li>
      <p className="petit">
        <strong>{fmtJourAnnee(e.date)}</strong> · {e.texteChange ? 'réponse modifiée' : '« Pourquoi j\'y crois » modifié'}
      </p>
      {e.texteChange && (
        <>
          <p className="petit texte-libre">« {e.texte} »</p>
          <details>
            <summary className="petit">Avant : « {couper(surUneLigne(e.ancienTexte), 30)} »</summary>
            <p className="citation texte-libre">« {e.ancienTexte} »</p>
          </details>
        </>
      )}
      {e.pourquoiChange && (
        <details>
          <summary className="petit">« Pourquoi » d'avant</summary>
          <p className="citation texte-libre">{e.ancienPourquoi ? `« ${e.ancienPourquoi} »` : 'Pas encore écrit.'}</p>
        </details>
      )}
      {raisonDe(e)}
    </li>
  )
}

/**
 * Vue d'une réponse (CA-23, parties étapes 4 et 5) : rang, texte, « Pourquoi j'y crois », Modifier (CA-24)
 * et son historique (versions précédentes intactes, changements de rang, écartée, rétablie).
 * Science (étape 10), contradictions (9), astuces (12) et sous-questions (7) arrivent avec leurs étapes.
 */
export function Reponse({ id }: { id: string }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const [modifier, setModifier] = useState(false)
  const r = etat.reponses.get(id)
  const q = r && !r.supprimeLe ? questionActive(etat, r.questionId) : undefined
  const v = versionCourante(etat, id)
  if (!r || !q || !v) return <Introuvable />

  const rang = rangDe(etat, id)
  const filVert = rang === 1 && questionDansFilVert(etat, q.id)
  const histo = historiqueReponse(etat, id)

  return (
    <Ecran titre={v.texte} titreEnPage>
      <p className={filVert ? 'etiquette vert' : 'etiquette'}>
        {filVert && <Pastille />}
        {etiquetteRang(rang, estEcartee(etat, id), filVert)}
      </p>
      <h1 className={filVert ? 'grand-texte n1 texte-libre' : 'grand-texte texte-libre'} id="titre-ecran" tabIndex={-1}>
        {v.texte}
      </h1>
      <button type="button" className="btn-texte petit repond-a" onClick={() => aller(cheminQuestion(q.id))}>
        Répond à : {q.texte}
      </button>
      <section className="carte carte-pad" aria-labelledby="t-pourquoi">
        <h2 id="t-pourquoi" className="section-titre">
          Pourquoi j'y crois
        </h2>
        <p className="texte-section texte-libre">{v.pourquoi ? v.pourquoi : <span className="doux">Pas encore écrit.</span>}</p>
        <div className="actions-section">
          <button type="button" className="btn" onClick={() => setModifier(true)}>
            Modifier
          </button>
        </div>
      </section>
      <section className="carte carte-pad" aria-labelledby="t-histo">
        <h2 id="t-histo" className="section-titre">
          Historique
        </h2>
        <ul className="histo">
          {histo.map((e, i) => (
            <Entree key={i} e={e} />
          ))}
        </ul>
      </section>
      {modifier && <ModifierReponse reponseId={id} onFermer={() => setModifier(false)} />}
    </Ecran>
  )
}
