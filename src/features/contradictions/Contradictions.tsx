import { useId, useState } from 'react'
import type { Contradiction } from '../../db/types'
import { ecrire } from '../../db/ecrire'
import { ErreurAction, retirerContradiction } from '../../domain/actions'
import { contradictionsActives, contradictionsHorsFilVert } from '../../domain/contradictions'
import type { Etat } from '../../domain/etat'
import { reponsesFilVert } from '../../domain/filVert'
import { texteReponse } from '../../domain/reponses'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { Icone } from '../../ui/Icone'
import { cheminQuestion, cheminReponse } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { PourquoiIA } from '../../ui/PourquoiIA'
import { texteDeSession } from '../../ui/session'
import { couper, guillemets, surUneLigne, typo } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { CIBLE_FIL_VERT } from '../../domain/approfondir/session'
import { useOuvrirApprofondir } from '../approfondir/ouvrir'
import { CorpsLien } from './Marques'
import { useVerrou } from '../../ui/verrou'

/** Section « Hors fil vert (N) » ouverte ou repliée : gardé pour la session (comme « Encore ouvertes »). */
const sessionHors = texteDeSession('guide-de-vie:contra-hors-fil-vert')
const ID_BOUTON_HORS = 'btn-contra-hors'

/** Textes de l'écran (Design F6 DF9). */
const DEFINITION =
  "Une contradiction, ce sont deux réponses de ton fil vert qui ne peuvent pas être vraies en même temps. Une simple nuance ou une tension n'en est pas une."
const A_LA_MAIN = 'À la main : ouvre une réponse, puis touche « Marquer une contradiction ».'
const OU_A_LA_MAIN = 'Ou à la main : ouvre une réponse, puis touche « Marquer une contradiction ».'
const AIDE_IA = 'Une IA relit tout ton fil vert et te propose des paires ; tu choisis.'
const MOINS_DE_DEUX = 'Il faut au moins 2 réponses dans ton fil vert pour y chercher des contradictions.'

/** « Revoir « question » » (Design, phase 2) : ouvre la question de cette réponse, même libellé que dans l'alerte. */
function Revoir({ etat, reponseId, aller }: { etat: Etat; reponseId: string; aller: (chemin: string) => void }) {
  const questionId = etat.reponses.get(reponseId)?.questionId
  const q = questionId ? etat.questions.get(questionId) : undefined
  if (!q) return null
  return (
    <div className="contra-revoir">
      <button type="button" className="btn-texte petit texte-libre" onClick={() => aller(cheminQuestion(q.id))}>
        Revoir {guillemets(couper(surUneLigne(q.texte), 40))}
      </button>
    </div>
  )
}

/**
 * « Chercher avec l'IA » (F6, CA-102, DF3) : bloc « Deux façons d'en trouver » (état vide, bouton plein) ou « En
 * trouver d'autres » (sous la liste, bouton bordé), avec l'aide et la façon « à la main ».
 */
function Trouver({ titre, plein, chercher }: { titre: string; plein: boolean; chercher: () => void }) {
  const id = useId()
  return (
    <section className="contra-trouver" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="section-titre">
        {titre}
      </h2>
      <button type="button" className={plein ? 'btn btn-principal btn-plein' : 'btn btn-plein'} aria-describedby={`${id}-a`} onClick={chercher}>
        Chercher avec l'IA
      </button>
      <p className="petit doux" id={`${id}-a`}>
        {typo(AIDE_IA)}
      </p>
      <p className="petit">{typo(plein ? A_LA_MAIN : OU_A_LA_MAIN)}</p>
    </section>
  )
}

/** État vide (CA-102, DF3) : définition, puis les deux exemples si le fil vert a au moins 2 réponses. */
function EtatVide({ assez, chercher }: { assez: boolean; chercher: () => void }) {
  if (!assez)
    return (
      <>
        <div className="note contra-vide">
          <p>{typo(DEFINITION)}</p>
        </div>
        <div className="note">{typo(MOINS_DE_DEUX)}</div>
      </>
    )
  return (
    <>
      <div className="note contra-vide">
        <p>{typo(DEFINITION)}</p>
        <p>
          <strong>{typo('Contradiction :')}</strong> {guillemets("Il n'y a rien après la mort")} et{' '}
          {guillemets('Je retrouverai mes proches après ma mort')}. Si l'une est vraie, l'autre est fausse.
        </p>
        <p>
          <strong>{typo('Simple tension :')}</strong> {guillemets('Il faut dire la vérité')} et{' '}
          {guillemets("Il faut protéger ceux qu'on aime")}. Elles tirent parfois en sens contraires, mais les deux peuvent
          être vraies.
        </p>
      </div>
      <Trouver titre="Deux façons d'en trouver" plein chercher={chercher} />
    </>
  )
}

/**
 * Écran Contradictions (CA-38, F6 CA-102 à CA-105, `#/contradictions`, chunk paresseux) : état vide qui explique ce
 * qu'est une contradiction ; sinon les paires actives, chaque réponse cliquable, « Revoir », « Pourquoi, selon l'IA »
 * et « Ce n'est plus une contradiction » (retrait logique, daté) ; en dernier la section repliée « Hors fil vert (N) ».
 */
export function Contradictions() {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const toast = useToast()
  const attendre = useAttendreEtat()
  const idSection = useId()
  const [echec, setEchec] = useState<string | undefined>()
  const [ouvert, setOuvert] = useState(() => sessionHors.lire() === 'ouvert')
  const verrou = useVerrou() // l'écran reste : relâché après l'affichage qui suit le succès (double tap)
  const approfondir = useOuvrirApprofondir()
  const chercher = () => approfondir.ouvrir(CIBLE_FIL_VERT, 'contradictions')
  const paires = contradictionsActives(etat)
  const hors = contradictionsHorsFilVert(etat)
  const fv = reponsesFilVert(etat)
  const assez = fv.size >= 2
  const court = (id: string) => couper(surUneLigne(texteReponse(etat, id)), 40)

  async function retirer(id: string, depuisHors: boolean) {
    if (!verrou.prendre()) return
    // Après un retrait hors fil vert, le focus va au bouton de la section, sauf si elle disparaît (DF4).
    const resteHors = depuisHors && hors.length > 1
    try {
      const e = retirerContradiction(etat, id)
      await ecrire(e)
      await attendre(e)
      verrou.relacherApresAffichage()
      setEchec(undefined)
      // La carte disparaît : le focus revient sur le titre de l'écran (ou le bouton de la section).
      document.getElementById(resteHors ? ID_BOUTON_HORS : 'titre-ecran')?.focus()
      toast('Lien « contredit » retiré')
    } catch (e) {
      verrou.relacher()
      setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  const boutonRetirer = (c: Contradiction, depuisHors: boolean) => (
    <div className="carte-pad contra-actions">
      <button
        type="button"
        className="btn btn-plein"
        aria-label={`Ce n'est plus une contradiction : « ${court(c.a)} » et « ${court(c.b)} »`}
        onClick={() => void retirer(c.id, depuisHors)}
      >
        Ce n'est plus une contradiction
      </button>
    </div>
  )

  const basculer = () => {
    const v = !ouvert
    setOuvert(v)
    sessionHors.ecrire(v ? 'ouvert' : '')
  }

  return (
    <Ecran titre={`Contradictions (${paires.length})`}>
      {paires.length === 0 ? (
        <EtatVide assez={assez} chercher={chercher} />
      ) : (
        <p className="doux">
          {typo(
            "Chaque paire : deux réponses de ton fil vert qui ne peuvent pas être vraies en même temps. Pour trancher : change le classement d'une des deux questions, ou retire le lien.",
          )}
        </p>
      )}
      {echec && (
        <p className="erreur-champ" role="alert">
          {echec}
        </p>
      )}
      {paires.length > 0 && (
        <>
          <ul className="liste-contra">
            {paires.map((c) => (
              <li key={c.id} className="carte" data-contra={c.id}>
                <button type="button" className="ligne-lien" onClick={() => aller(cheminReponse(c.a))}>
                  <CorpsLien etat={etat} reponseId={c.a} />
                  <Icone nom="droite" />
                </button>
                <Revoir etat={etat} reponseId={c.a} aller={aller} />
                <p className="attention contra-entre">
                  <Icone nom="alerte" petite /> contredit
                </p>
                <button type="button" className="ligne-lien" onClick={() => aller(cheminReponse(c.b))}>
                  <CorpsLien etat={etat} reponseId={c.b} />
                  <Icone nom="droite" />
                </button>
                <Revoir etat={etat} reponseId={c.b} aller={aller} />
                <PourquoiIA texte={c.note} />
                {boutonRetirer(c, false)}
              </li>
            ))}
          </ul>
          <Trouver titre="En trouver d'autres" plein={false} chercher={chercher} />
        </>
      )}
      {hors.length > 0 && (
        <section className="contra-hors" aria-labelledby={`${idSection}-t`}>
          <h2 id={`${idSection}-t`} className="section-titre">
            <button
              type="button"
              id={ID_BOUTON_HORS}
              className="btn-deplier"
              aria-expanded={ouvert}
              aria-controls={ouvert ? `${idSection}-l` : undefined}
              onClick={basculer}
            >
              <Icone nom={ouvert ? 'bas' : 'droite'} petite /> Hors fil vert ({hors.length})
            </button>
          </h2>
          {ouvert && (
            <>
              <p className="petit doux">
                Elles ne comptent pas tant qu'une des deux réponses n'est pas dans ton fil vert.
              </p>
              <ul className="liste-contra" id={`${idSection}-l`}>
                {hors.map((c) => (
                  <li key={c.id} className="carte">
                    <button type="button" className="ligne-lien" onClick={() => aller(cheminReponse(c.a))}>
                      <CorpsLien etat={etat} reponseId={c.a} horsFilVert={!fv.has(c.a)} />
                      <Icone nom="droite" />
                    </button>
                    <p className="petit doux contra-entre-hors">contredit</p>
                    <button type="button" className="ligne-lien" onClick={() => aller(cheminReponse(c.b))}>
                      <CorpsLien etat={etat} reponseId={c.b} horsFilVert={!fv.has(c.b)} />
                      <Icone nom="droite" />
                    </button>
                    <PourquoiIA texte={c.note} />
                    {boutonRetirer(c, true)}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      {approfondir.feuille}
    </Ecran>
  )
}
