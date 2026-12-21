import { useId, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import type { EvaluationScience } from '../../db/types'
import { ErreurAction, marquerSourceVerifiee } from '../../domain/actions'
import { fmtJourAnnee } from '../../domain/dates'
import { reponsesFilVert } from '../../domain/filVert'
import {
  aRevoir,
  AVERTISSEMENT_CONTRAIRE,
  evaluationCourante,
  evaluationsDe,
  infoNiveau,
  libelleOrigine,
  sourcesAffichables,
  urlVerification,
} from '../../domain/science'
import type { Source } from '../../db/types'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Icone } from '../../ui/Icone'
import { IndicateurScience } from '../../ui/IndicateurScience'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { FeuilleEvaluation } from './FeuilleEvaluation'
import { useVerrou } from '../../ui/verrou'

const majuscule = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** Une source : texte (lien http(s) filtré à nouveau au rendu), état « vérifiée », « Vérifier » / « J'ai vérifié ». */
function LigneSource({ s, n, onVerifiee }: { s: Source; n: number; onVerifiee: () => void }) {
  const [ouverte, setOuverte] = useState(false)
  const court = couper(surUneLigne(s.texte), 40)
  return (
    <li className="sc-source">
      {s.url ? (
        <a className="sc-lien texte-libre" href={s.url} target="_blank" rel="noopener noreferrer">
          {s.texte}
          <span className="sr"> (lien externe)</span>
        </a>
      ) : (
        <span className="texte-libre">{s.texte}</span>
      )}
      {s.verifiee ? (
        <span className="petit sc-verifiee">✓ vérifiée</span>
      ) : (
        <span className="sc-a-verifier">
          <span className="tag petit doux">
            <span aria-hidden="true">? </span>non vérifiée
          </span>
          <a
            className="btn"
            href={urlVerification(s.texte)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Vérifier « ${court} » sur Google Scholar`}
            onClick={() => setOuverte(true)}
          >
            Vérifier
          </a>
          {ouverte && (
            <button type="button" className="btn" aria-label={`J'ai vérifié la source ${n}`} onClick={onVerifiee}>
              J'ai vérifié
            </button>
          )}
        </span>
      )}
    </li>
  )
}

function EntreeHistorique({ e }: { e: EvaluationScience }) {
  return (
    <li>
      <p className="petit sc-histo-ligne">
        <strong>{fmtJourAnnee(e.creeLe)}</strong>
        <span aria-hidden="true"> · </span>
        <IndicateurScience niveau={e.niveau} long afficherNonEvalue sansPrefixe />
      </p>
      <p className="petit doux">{libelleOrigine(e.origine)}</p>
      {e.justification && (
        <details>
          <summary className="petit">Justification</summary>
          <p className="citation texte-libre">{guillemets(e.justification)}</p>
        </details>
      )}
    </li>
  )
}

interface Props {
  cible: EvaluationScience['cible']
  cibleId: string
  /** Texte évalué (rappelé dans la feuille d'évaluation). */
  texte: string
  /** Titre de la carte (astuce, étape 12 : « Le pourquoi, selon la science »). */
  titre?: string
}

/**
 * Carte « Ce qu'en dit la science » en variante détaillée (CA-S1, CA-S3, CA-S6, CA-S9 ; Design D9.3, D9.7) :
 * avertissement doux si la réponse est dans le fil vert et « Contredit par les preuves », mention « à revoir »,
 * indicateur, explication du niveau, justification, sources, origine et date, « Évaluer » / « Mettre à jour »,
 * historique de l'évaluation (replié).
 */
export function CarteScience({ cible, cibleId, texte, titre = "Ce qu'en dit la science" }: Props) {
  const etat = useDonnees()
  const toast = useToast()
  const attendre = useAttendreEtat()
  const id = useId()
  const [feuille, setFeuille] = useState(false)
  const [histoOuvert, setHistoOuvert] = useState(false)
  const [echec, setEchec] = useState<string | undefined>()
  const verrou = useVerrou() // la carte reste : relâché après l'affichage qui suit le succès (double tap)
  const courante = evaluationCourante(etat, cibleId)
  const evals = evaluationsDe(etat, cibleId)
  const niveau = courante?.niveau ?? 'non_evalue'
  const nonEvalue = niveau === 'non_evalue'
  const revoir = cible === 'reponse' && aRevoir(etat, cibleId)
  const avertir = cible === 'reponse' && niveau === 'contraire' && reponsesFilVert(etat).has(cibleId)
  const sources = courante && !nonEvalue ? sourcesAffichables(courante.sources) : []

  async function verifier(index: number) {
    if (!verrou.prendre()) return
    try {
      const e = marquerSourceVerifiee(etat, cibleId, index)
      await ecrire(e)
      await attendre(e)
      verrou.relacherApresAffichage()
      setEchec(undefined)
      if (e.length) toast('Source marquée vérifiée')
    } catch (e) {
      verrou.relacher()
      setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  return (
    <section className="carte carte-pad carte-science" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="section-titre">
        {titre}
      </h2>
      {avertir && <p className="sc-avert">{AVERTISSEMENT_CONTRAIRE}</p>}
      {revoir && (
        <div className="sc-revoir">
          <p>
            <Icone nom="actualiser" petite /> Évaluée avant la dernière modification du texte — à revoir ?
          </p>
          <button type="button" className="btn" onClick={() => setFeuille(true)}>
            Mettre à jour
          </button>
        </div>
      )}
      <p className="sc-principal">
        <IndicateurScience niveau={niveau} taille="detaillee" />
      </p>
      <p className="petit doux">{nonEvalue ? 'Est-ce établi par la science, débattu, ou hors de son champ ?' : infoNiveau(niveau).explication}</p>
      {courante && !nonEvalue && courante.justification && <p className="citation texte-libre">{guillemets(courante.justification)}</p>}
      {sources.length > 0 && (
        <div>
          <h3 className="sc-sous-titre">Sources</h3>
          <ul className="sc-sources">
            {sources.map((s, i) => (
              <LigneSource key={i} s={s} n={i + 1} onVerifiee={() => void verifier(i)} />
            ))}
          </ul>
          {sources.some((s) => !s.verifiee) && typeof navigator !== 'undefined' && navigator.onLine === false && (
            <p className="petit doux">Pas de connexion : tu pourras vérifier plus tard.</p>
          )}
        </div>
      )}
      {courante && (
        <p className="petit doux">
          {majuscule(libelleOrigine(courante.origine))} · {fmtJourAnnee(courante.creeLe)}
        </p>
      )}
      {echec && (
        <p className="erreur-champ" role="alert">
          {echec}
        </p>
      )}
      <div className="actions-section">
        <button type="button" className={nonEvalue ? 'btn btn-principal' : 'btn'} onClick={() => setFeuille(true)}>
          {nonEvalue ? 'Évaluer' : 'Mettre à jour'}
        </button>
      </div>
      {evals.length > 0 && (
        <>
          <button
            type="button"
            className="btn-deplier"
            aria-expanded={histoOuvert}
            aria-controls={histoOuvert ? `${id}-h` : undefined}
            onClick={() => setHistoOuvert((o) => !o)}
          >
            <Icone nom={histoOuvert ? 'bas' : 'droite'} petite /> Historique de l'évaluation ({evals.length})
          </button>
          {histoOuvert && (
            <ul className="histo sc-histo" id={`${id}-h`}>
              {[...evals].reverse().map((e) => (
                <EntreeHistorique key={e.id} e={e} />
              ))}
            </ul>
          )}
        </>
      )}
      {feuille && <FeuilleEvaluation cible={cible} cibleId={cibleId} texte={texte} onFermer={() => setFeuille(false)} />}
    </section>
  )
}
