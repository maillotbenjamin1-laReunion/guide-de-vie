import { useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { sousQuestions } from '../../domain/arbre'
import { ajouterSousQuestion, ecarterReponse, ErreurAction, suppressionReponse } from '../../domain/actions'
import { estEcartee, rang as rangDe } from '../../domain/classement'
import { fmtJourAnnee } from '../../domain/dates'
import { questionDansFilVert } from '../../domain/filVert'
import { questionActive } from '../../domain/questions'
import { historiqueReponse, libelleRang, type EntreeReponse } from '../../domain/historique'
import { versionCourante } from '../../domain/reponses'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { Icone } from '../../ui/Icone'
import { useToast } from '../../ui/Toast'
import { avecPlacees, phraseOrphelins } from '../accueil/textes'
import { FormulaireQuestion } from '../question/FormulaireQuestion'
import { LignesSousQuestions } from '../question/SousQuestions'
import { Ecran } from '../../ui/Ecran'
import { cheminQuestion } from '../../ui/libelleEcran'
import { Pastille } from '../../ui/LigneN1'
import { useNavigation } from '../../ui/Navigation'
import { couper, surUneLigne } from '../../ui/texte'
import { Introuvable } from '../bientot/Bientot'
import { EntreeSousQuestion } from '../question/EntreeSousQuestion'
import { VIA } from '../question/libellesHistorique'
import { etiquetteRang } from './etiquette'
import { ModifierReponse } from './ModifierReponse'

const raisonDe = (e: { raison?: string }) => e.raison && <p className="citation texte-libre">« {e.raison} »</p>

function Entree({ e }: { e: EntreeReponse }) {
  if (e.type === 'sousQuestion' || e.type === 'sousQuestionRetiree') return <EntreeSousQuestion e={e} />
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

type Feuilles = 'modifier' | 'sousQuestion' | 'supprimer' | null

/**
 * Vue d'une réponse (CA-23, parties étapes 4, 5 et 7) : rang, texte, « Pourquoi j'y crois », Modifier (CA-24),
 * « Sous-questions (N) » (CA-25), son historique (versions, rangs, sous-questions) et « Supprimer cette
 * réponse… » avec « Écarter » proposé d'abord (CA-29).
 * Science (étape 10), contradictions (9) et astuces (12) arrivent avec leurs étapes.
 */
export function Reponse({ id }: { id: string }) {
  const etat = useDonnees()
  const nav = useNavigation()
  const { aller } = nav
  const toast = useToast()
  const attendre = useAttendreEtat()
  const [feuille, setFeuille] = useState<Feuilles>(null)
  const [echec, setEchec] = useState<string | undefined>()
  const r = etat.reponses.get(id)
  const q = r && !r.supprimeLe ? questionActive(etat, r.questionId) : undefined
  const v = versionCourante(etat, id)
  if (!r || !q || !v) return <Introuvable />

  const rang = rangDe(etat, id)
  const filVert = rang === 1 && questionDansFilVert(etat, q.id)
  const histo = historiqueReponse(etat, id)
  const sous = sousQuestions(etat, id)
  const ecartee = estEcartee(etat, id)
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
    try {
      const e = ecarterReponse(etat, id)
      await ecrire(e)
      await attendre(e)
      fermer()
      toast("Réponse écartée : elle reste dans l'historique")
    } catch (e) {
      erreur(e)
    }
  }

  async function supprimer() {
    try {
      const r = suppressionReponse(etat, id)
      await ecrire(r.ecritures)
      await attendre(r.ecritures)
      fermer()
      nav.retour()
      toast(avecPlacees('Réponse supprimée', r.placees.map((q) => etat.questions.get(q)?.texte ?? '')))
    } catch (e) {
      erreur(e)
    }
  }

  return (
    <Ecran titre={v.texte} titreEnPage>
      <p className={filVert ? 'etiquette vert' : 'etiquette'}>
        {filVert && <Pastille />}
        {etiquetteRang(rang, ecartee, filVert)}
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
          <button type="button" className="btn" onClick={() => setFeuille('modifier')}>
            Modifier
          </button>
        </div>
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
      {feuille === 'sousQuestion' && (
        <FormulaireQuestion
          titre="Nouvelle sous-question"
          bouton="Ajouter"
          note={`Sous « ${couper(surUneLigne(v.texte), 60)} »`}
          action={(e, t) => ajouterSousQuestion(e, id, t)}
          messageOk="Sous-question ajoutée"
          onFermer={fermer}
        />
      )}
      {feuille === 'supprimer' && (
        <Feuille titre="Supprimer cette réponse ?" onFermer={fermer} centre>
          <p>
            « {couper(surUneLigne(v.texte), 80)} » sera masquée. Rien n'est effacé : elle reste dans tes sauvegardes.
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
