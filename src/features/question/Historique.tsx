import { fmtJourAnnee } from '../../domain/dates'
import type { Etat } from '../../domain/etat'
import { historiqueQuestion, type EntreeQuestion, type LigneHisto, type QuestionLiee } from '../../domain/historique'
import { questionActive } from '../../domain/questions'
import { texteReponse } from '../../domain/reponses'
import { useDonnees } from '../../ui/Donnees'
import { cheminQuestion } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { Ecran } from '../../ui/Ecran'
import { couper, surUneLigne, guillemets, typo } from '../../ui/texte'
import { Introuvable } from '../bientot/Bientot'
import { EntreeContradiction } from './EntreeContradiction'
import { EntreeScience } from './EntreeScience'
import { EntreeSousQuestion } from './EntreeSousQuestion'
import { rangsDe, titreClassement, VIA } from './libellesHistorique'

/** Un classement passé : rangs numérotés (« ? » pour « Je ne sais pas encore »), la tête en gras. */
function ListeClassement({ titre, lignes }: { titre: string; lignes: LigneHisto[] }) {
  const rangs = rangsDe(lignes)
  return (
    <div>
      <p className="doux">{titre}</p>
      <ol className="liste-classement">
        {lignes.map((l, i) => {
          const rang = rangs[i]
          return (
            <li key={l.id} className={i === 0 && rang !== null ? 'tete' : undefined}>
              <span aria-hidden="true">{rang === null ? '?' : `${rang}.`}</span>{' '}
              {rang === null ? (
                <span className="jsnp">Je ne sais pas encore</span>
              ) : (
                <span className="texte-libre">
                  <span className="sr">{`n°${rang} : `}</span>
                  {couper(surUneLigne(l.texte), 40)}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** F5 (DP8) : question liée qui s'ouvre d'un toucher si elle existe encore ; sinon texte lisible + « (supprimée) ». */
function Liee({ q }: { q: QuestionLiee }) {
  const { aller } = useNavigation()
  const t = guillemets(couper(surUneLigne(q.texte), 60))
  if (q.supprimee) return <span className="doux texte-libre">{t} (supprimée)</span>
  return (
    <button type="button" className="btn-texte texte-libre lien-histo" onClick={() => aller(cheminQuestion(q.id))}>
      {t}
    </button>
  )
}

function Entree({ e, etat }: { e: EntreeQuestion; etat: Etat }) {
  const date = <strong>{fmtJourAnnee(e.date)}</strong>
  if (e.type === 'creeeEnPrecisant' || e.type === 'precisee')
    return (
      <li>
        <p className="petit">
          {date} · {e.type === 'creeeEnPrecisant' ? 'Créée en précisant' : 'Précisée en'}
        </p>
        {/* Lien seul sur sa ligne (bouton de 44 px) ; « via Approfondir » en dessous : l'interligne reste régulier à 320 px. */}
        <p className="petit">
          <Liee q={e.type === 'creeeEnPrecisant' ? e.depart : e.question} />
        </p>
        {e.type === 'creeeEnPrecisant' && <p className="petit doux">{VIA.approfondir}</p>}
      </li>
    )
  if (e.type === 'sousQuestion' || e.type === 'sousQuestionRetiree')
    return <EntreeSousQuestion e={e} sous={texteReponse(etat, e.reponseId)} />
  if (e.type === 'contradiction' || e.type === 'contradictionRetiree') return <EntreeContradiction e={e} avecReponse />
  if (e.type === 'science') return <EntreeScience e={e} avecReponse />
  if (e.type === 'ajoutee') {
    const via = e.via && VIA[e.via]
    return (
      <li>
        <p className="petit">
          {date} · {e.enN1 ? 'réponse ajoutée en n°1' : 'réponse ajoutée'}
        </p>
        <p className="petit texte-libre">
          {guillemets(e.texte)}{via && <span className="doux"> ({via})</span>}
        </p>
      </li>
    )
  }
  if (e.type === 'modifiee')
    return (
      <li>
        <p className="petit">
          {date} · {e.texteChange ? 'réponse modifiée' : '« Pourquoi j\'y crois » modifié'}
        </p>
        <p className="petit texte-libre">{guillemets(e.texte)}</p>
        {e.texteChange && (
          <details>
            <summary className="petit">Avant : {guillemets(couper(surUneLigne(e.ancienTexte), 30))}</summary>
            <p className="citation texte-libre">{guillemets(e.ancienTexte)}</p>
          </details>
        )}
        {e.pourquoiChange && (
          <details>
            <summary className="petit">« Pourquoi » d'avant</summary>
            <p className="citation texte-libre">{e.ancienPourquoi ? `« ${e.ancienPourquoi} »` : 'Pas encore écrit.'}</p>
          </details>
        )}
        {e.raison && <p className="citation texte-libre">{guillemets(e.raison)}</p>}
      </li>
    )
  return (
    <li>
      <p className="petit">
        {date} · {titreClassement(e)}
      </p>
      {e.ecartees.map((l) => (
        <p key={`e-${l.id}`} className="petit texte-libre">
          Écartée : <span className="barre">{guillemets(l.texte)}</span>
        </p>
      ))}
      {e.retablies.map((l) => (
        <p key={`r-${l.id}`} className="petit texte-libre">
          Rétablie : {guillemets(l.texte)}
        </p>
      ))}
      {(e.ordreChange || e.ecartees.length > 0) && (
        <div className="avant-apres">
          <ListeClassement titre="Avant" lignes={e.avant} />
          <span className="fl" aria-hidden="true">
            →
          </span>
          <ListeClassement titre="Après" lignes={e.apres} />
        </div>
      )}
      {e.raison && <p className="citation texte-libre">{guillemets(e.raison)}</p>}
    </li>
  )
}

/** Historique d'une question (CA-30), du plus récent au plus ancien. */
export function Historique({ id }: { id: string }) {
  const etat = useDonnees()
  const q = questionActive(etat, id)
  if (!q) return <Introuvable />
  const entrees = historiqueQuestion(etat, id)
  return (
    <Ecran titre="Historique" titreEnPage>
      <div>
        <h1 className="titre-page" id="titre-ecran" tabIndex={-1}>
          Historique
        </h1>
        <p className="doux texte-libre">{typo(q.texte)}</p>
      </div>
      {entrees.length === 0 ? (
        <div className="note">Rien n'a encore changé depuis la création.</div>
      ) : (
        <>
          <p className="petit doux">Du plus récent au plus ancien. Rien n'est jamais effacé.</p>
          <ul className="histo carte carte-pad">
            {entrees.map((e, i) => (
              <Entree key={`${e.type}-${e.date}-${i}`} e={e} etat={etat} />
            ))}
          </ul>
        </>
      )}
    </Ecran>
  )
}
