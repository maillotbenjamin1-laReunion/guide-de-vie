import { useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { sousQuestions } from '../../domain/arbre'
import {
  ajouterSousQuestion,
  ecarterReponse,
  ErreurAction,
  marquerContradiction,
  retirerContradiction,
  retirerSoutien,
  soutenirReponse,
  suppressionReponse,
} from '../../domain/actions'
import { soutiensDeLaReponse } from '../../domain/astuces'
import { estEcartee, rang as rangDe } from '../../domain/classement'
import { liensDe } from '../../domain/contradictions'
import { fmtJourAnnee } from '../../domain/dates'
import { questionDansFilVert } from '../../domain/filVert'
import { questionActive } from '../../domain/questions'
import { historiqueReponse, libelleRang, type EntreeReponse } from '../../domain/historique'
import { texteReponse, versionCourante } from '../../domain/reponses'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { useToast } from '../../ui/Toast'
import { avecPlacees, phraseOrphelins } from '../accueil/textes'
import { FormulaireQuestion } from '../question/FormulaireQuestion'
import { useOuvrirApprofondir } from '../approfondir/ouvrir'
import { LignesSousQuestions } from '../question/SousQuestions'
import { Ecran } from '../../ui/Ecran'
import { cheminAstuce, cheminQuestion, cheminReponse } from '../../ui/libelleEcran'
import { Pastille } from '../../ui/LigneN1'
import { useNavigation } from '../../ui/Navigation'
import { PourquoiIA } from '../../ui/PourquoiIA'
import { CorpsAstuce } from '../../ui/Resultats'
import { SelecteurAstuce, SelecteurReponse } from '../../ui/Selecteur'
import { MESSAGE_SOUTIEN } from '../astuces/textes'
import { couper, surUneLigne, guillemets, typo } from '../../ui/texte'
import { Introuvable } from '../bientot/Bientot'
import { BoutonApprofondir } from '../approfondir/BoutonApprofondir'
import { useEcritureControlee } from '../contradictions/ecritureControlee'
import { Attention, CorpsLien } from '../contradictions/Marques'
import { EntreeContradiction } from '../question/EntreeContradiction'
import { EntreeScience } from '../question/EntreeScience'
import { CarteScience } from '../science/CarteScience'
import { EntreeSousQuestion } from '../question/EntreeSousQuestion'
import { VIA } from '../question/libellesHistorique'
import { etiquetteRang } from './etiquette'
import { ModifierReponse } from './ModifierReponse'
import { useVerrou } from '../../ui/verrou'

const raisonDe = (e: { raison?: string }) => e.raison && <p className="citation texte-libre">{guillemets(e.raison)}</p>

function Entree({ e }: { e: EntreeReponse }) {
  if (e.type === 'sousQuestion' || e.type === 'sousQuestionRetiree') return <EntreeSousQuestion e={e} />
  if (e.type === 'contradiction' || e.type === 'contradictionRetiree') return <EntreeContradiction e={e} />
  if (e.type === 'science') return <EntreeScience e={e} />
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
        <p className="petit texte-libre">{guillemets(e.texte)}</p>
      </li>
    )
  return (
    <li>
      <p className="petit">
        <strong>{fmtJourAnnee(e.date)}</strong> · {e.texteChange ? 'réponse modifiée' : '« Pourquoi j\'y crois » modifié'}
      </p>
      {e.texteChange && (
        <>
          <p className="petit texte-libre">{guillemets(e.texte)}</p>
          <details>
            <summary className="petit">Avant : {guillemets(couper(surUneLigne(e.ancienTexte), 30))}</summary>
            <p className="citation texte-libre">{guillemets(e.ancienTexte)}</p>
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

type Feuilles = 'modifier' | 'sousQuestion' | 'supprimer' | 'marquer' | 'accrocher' | null

/**
 * Vue d'une réponse (CA-23, parties étapes 4, 5, 7 et 9) : rang, texte, « Pourquoi j'y crois », Modifier (CA-24),
 * « Contredit (N) » avec « Marquer une contradiction » (CA-36, CA-39), « Sous-questions (N) » (CA-25), son
 * historique (versions, rangs, sous-questions, contradictions) et « Supprimer cette réponse… » avec « Écarter »
 * proposé d'abord (CA-29). Écarter ou supprimer la n°1 fait monter la suivante : simulé d'abord (CA-37).
 * « Ce qu'en dit la science » juste après « Pourquoi j'y crois » (CA-S1, étape 10). « Astuces qui la soutiennent (N) » avec
 * « Accrocher une astuce » et « Retirer » par lien (CA-47, étape 12 ; ne touche ni au classement ni au fil vert).
 */
export function Reponse({ id }: { id: string }) {
  const etat = useDonnees()
  const nav = useNavigation()
  const { aller } = nav
  const toast = useToast()
  const attendre = useAttendreEtat()
  const ecrireControle = useEcritureControlee()
  // L'écran reste monté : verrou relâché après l'affichage qui suit le succès (double tap).
  const verrou = useVerrou()
  const preciser = useOuvrirApprofondir()
  const [feuille, setFeuille] = useState<Feuilles>(null)
  const [echec, setEchec] = useState<string | undefined>()
  const [echecLien, setEchecLien] = useState<string | undefined>()
  const [echecSoutien, setEchecSoutien] = useState<string | undefined>()
  const boutonMarquer = useRef<HTMLButtonElement>(null)
  const boutonAccrocher = useRef<HTMLButtonElement>(null)
  const r = etat.reponses.get(id)
  const q = r && !r.supprimeLe ? questionActive(etat, r.questionId) : undefined
  const v = versionCourante(etat, id)
  if (!r || !q || !v) return <Introuvable />

  const rang = rangDe(etat, id)
  const filVert = rang === 1 && questionDansFilVert(etat, q.id)
  const histo = historiqueReponse(etat, id)
  const sous = sousQuestions(etat, id)
  const ecartee = estEcartee(etat, id)
  const liens = liensDe(etat, id)
  const actives = liens.some((l) => l.active)
  const soutiens = soutiensDeLaReponse(etat, id)
  const fermer = () => {
    setFeuille(null)
    setEchec(undefined)
  }
  const erreur = (e: unknown) => setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
  let orphelins: string[] = []
  if (feuille === 'supprimer')
    try {
      orphelins = suppressionReponse(etat, id).placees.map((q) => etat.questions.get(q)?.texte ?? '')
    } catch {
      // Réponse supprimée entre-temps : l'écran affiche « introuvable ».
    }

  async function ecarter() {
    if (!verrou.prendre()) return
    try {
      const message = "Réponse écartée : elle reste dans l'historique"
      const issue = await ecrireControle(ecarterReponse(etat, id), { origine: { type: 'changement', questionId: q!.id }, message })
      fermer()
      verrou.relacherApresAffichage()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      erreur(e)
    }
  }

  /** « Marquer une contradiction » (CA-36) : simulé d'abord, l'alerte s'affiche si le lien devient actif (CA-37). */
  async function marquer(autre: string) {
    if (!verrou.prendre()) return
    try {
      const message = 'Contradiction marquée des deux côtés'
      const issue = await ecrireControle(marquerContradiction(etat, id, autre), { origine: { type: 'lien', reponseId: id }, message })
      fermer()
      verrou.relacherApresAffichage()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      fermer()
      toast(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  async function retirerLien(lienId: string) {
    if (!verrou.prendre()) return
    try {
      const e = retirerContradiction(etat, lienId)
      await ecrire(e)
      await attendre(e)
      verrou.relacherApresAffichage()
      setEchecLien(undefined)
      // La ligne disparaît : le focus passe sur « Marquer une contradiction ».
      boutonMarquer.current?.focus()
      toast('Lien « contredit » retiré')
    } catch (e) {
      verrou.relacher()
      setEchecLien(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  /** « Accrocher une astuce » (CA-47) : ne change ni le classement ni le fil vert, écriture directe. */
  async function accrocher(astuceId: string) {
    if (!verrou.prendre()) return
    try {
      const e = soutenirReponse(etat, astuceId, id)
      await ecrire(e)
      await attendre(e)
      fermer()
      verrou.relacherApresAffichage()
      toast(MESSAGE_SOUTIEN)
    } catch (e) {
      verrou.relacher()
      fermer()
      toast(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  async function retirerAstuce(soutienId: string) {
    if (!verrou.prendre()) return
    try {
      const e = retirerSoutien(etat, soutienId)
      await ecrire(e)
      await attendre(e)
      verrou.relacherApresAffichage()
      setEchecSoutien(undefined)
      // La ligne disparaît : le focus passe sur « Accrocher une astuce ».
      boutonAccrocher.current?.focus()
      toast('Lien « soutient » retiré')
    } catch (e) {
      verrou.relacher()
      setEchecSoutien(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  async function supprimer() {
    if (!verrou.prendre()) return
    try {
      const r = suppressionReponse(etat, id)
      const message = avecPlacees('Réponse supprimée', r.placees.map((q) => etat.questions.get(q)?.texte ?? ''))
      const issue = await ecrireControle(r.ecritures, { origine: { type: 'changement', questionId: q!.id }, message })
      fermer()
      verrou.relacherApresAffichage()
      // « Revoir » a déjà ouvert l'autre question ; « Annuler » laisse la réponse : on reste ici.
      if (issue === 'ecrit' || issue === 'averti' || issue === 'garde') nav.retour()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      erreur(e)
    }
  }

  return (
    <Ecran titre={v.texte} titreEnPage droite={<BoutonApprofondir cible={{ type: 'reponse', id }} />}>
      <p className={filVert ? 'etiquette vert' : 'etiquette'}>
        {filVert && <Pastille />}
        {etiquetteRang(rang, ecartee, filVert)}
      </p>
      <h1 className={filVert ? 'grand-texte n1 texte-libre' : 'grand-texte texte-libre'} id="titre-ecran" tabIndex={-1}>
        {typo(v.texte)}
      </h1>
      <button type="button" className="btn-texte petit repond-a" onClick={() => aller(cheminQuestion(q.id))}>
        Répond à : {typo(q.texte)}
      </button>
      <section className="carte carte-pad" aria-labelledby="t-pourquoi">
        <h2 id="t-pourquoi" className="section-titre">
          Pourquoi j'y crois
        </h2>
        <p className="texte-section texte-libre">{v.pourquoi ? v.pourquoi : <span className="doux">Pas encore écrit.</span>}</p>
        <div className="actions-section">
          <button type="button" className="btn" onClick={() => setFeuille('modifier')}>
            Modifier
          </button>
        </div>
      </section>
      <CarteScience cible="reponse" cibleId={id} texte={v.texte} />
      <section className={actives ? 'carte carte-pad bloc-contredit' : 'carte carte-pad'} aria-labelledby="t-contredit">
        <h2 id="t-contredit" className="section-titre">
          {actives ? <Attention texte={`Contredit (${liens.length})`} /> : `Contredit (${liens.length})`}
        </h2>
        {liens.length > 0 ? (
          <ul className="liste liste-contredit">
            {liens.map((l) => (
              <li key={l.contradiction.id}>
                <button type="button" className="ligne-lien" onClick={() => aller(cheminReponse(l.autre))}>
                  <CorpsLien etat={etat} reponseId={l.autre} horsFilVert={!l.active} aTrancher={l.active} />
                  <Icone nom="droite" />
                </button>
                <PourquoiIA texte={l.contradiction.note} />
                <button
                  type="button"
                  className="btn-texte btn-retirer-contra"
                  aria-label={`Ce n'est plus une contradiction avec « ${couper(surUneLigne(texteReponse(etat, l.autre)), 40)} »`}
                  onClick={() => void retirerLien(l.contradiction.id)}
                >
                  Ce n'est plus une contradiction
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="petit doux texte-section">Aucune contradiction marquée.</p>
        )}
        {echecLien && (
          <p className="erreur-champ" role="alert">
            {echecLien}
          </p>
        )}
        <button ref={boutonMarquer} type="button" className="btn-texte" onClick={() => setFeuille('marquer')}>
          <Icone nom="plus" petite /> Marquer une contradiction
        </button>
      </section>
      <section className="carte carte-pad" aria-labelledby="t-soutenue">
        <h2 id="t-soutenue" className="section-titre">
          Astuces qui la soutiennent ({soutiens.length})
        </h2>
        {soutiens.length > 0 && (
          <ul className="liste liste-contredit">
            {soutiens.map((s) => {
              const astuce = etat.astuces.get(s.astuceId)
              return (
                <li key={s.id}>
                  <button type="button" className="ligne-lien" onClick={() => aller(cheminAstuce(s.astuceId))}>
                    <CorpsAstuce etat={etat} id={s.astuceId} termes={[]} />
                    <Icone nom="droite" />
                  </button>
                  <button
                    type="button"
                    className="btn-texte btn-retirer-contra"
                    aria-label={`Retirer le lien avec l'astuce « ${couper(surUneLigne(astuce?.situation ?? ''), 40)} »`}
                    onClick={() => void retirerAstuce(s.id)}
                  >
                    Retirer le lien
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {echecSoutien && (
          <p className="erreur-champ" role="alert">
            {echecSoutien}
          </p>
        )}
        <button ref={boutonAccrocher} type="button" className="btn-texte" onClick={() => setFeuille('accrocher')}>
          <Icone nom="plus" petite /> Accrocher une astuce
        </button>
      </section>
      <section className="carte carte-pad" aria-labelledby="t-sous">
        <h2 id="t-sous" className="section-titre">
          Sous-questions ({sous.length})
        </h2>
        {sous.length > 0 && (
          <ul className="liste liste-sous-r">
            <LignesSousQuestions reponseId={id} />
          </ul>
        )}
        <button type="button" className="btn-texte" onClick={() => setFeuille('sousQuestion')}>
          <Icone nom="plus" petite /> Sous-question
        </button>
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
      <button type="button" className="btn-texte btn-danger" onClick={() => setFeuille('supprimer')}>
        Supprimer cette réponse…
      </button>
      {feuille === 'modifier' && <ModifierReponse reponseId={id} onFermer={fermer} />}
      {feuille === 'marquer' && (
        <SelecteurReponse
          titre="Contredit quelle réponse ?"
          exclure={[id, ...liens.map((l) => l.autre)]}
          onChoisir={(autre) => void marquer(autre)}
          onFermer={fermer}
        />
      )}
      {feuille === 'accrocher' && (
        <SelecteurAstuce
          titre="Accrocher quelle astuce ?"
          exclure={soutiens.map((s) => s.astuceId)}
          onChoisir={(a) => void accrocher(a)}
          onFermer={fermer}
        />
      )}
      {feuille === 'sousQuestion' && (
        <FormulaireQuestion
          titre="Nouvelle sous-question"
          bouton="Ajouter"
          note={`Sous « ${couper(surUneLigne(v.texte), 60)} »`}
          action={(e, t) => ajouterSousQuestion(e, id, t)}
          messageOk="Sous-question ajoutée"
          onFermer={fermer}
          onPreciser={(q) => preciser.ouvrir({ type: 'question', id: q }, 'preciser', { apresCreation: true })}
        />
      )}
      {preciser.feuille}
      {feuille === 'supprimer' && (
        <Feuille titre="Supprimer cette réponse ?" onFermer={fermer} centre>
          <p>
            {guillemets(couper(surUneLigne(v.texte), 80))} sera masquée. Rien n'est effacé : elle reste dans tes sauvegardes.
            {phraseOrphelins(orphelins)}
          </p>
          {!ecartee && (
            <>
              <p className="petit doux">Si elle ne te convainc plus, tu peux plutôt l'écarter : elle reste visible dans « Écartées ».</p>
              <button type="button" className="btn btn-plein" onClick={() => void ecarter()}>
                Écarter plutôt
              </button>
            </>
          )}
          {echec && (
            <p className="erreur-champ" role="alert">
              {echec}
            </p>
          )}
          <div className="rangee-btn">
            <button type="button" className="btn" data-focus onClick={fermer}>
              Annuler
            </button>
            <button type="button" className="btn btn-principal btn-danger" onClick={() => void supprimer()}>
              Supprimer
            </button>
          </div>
        </Feuille>
      )}
    </Ecran>
  )
}
