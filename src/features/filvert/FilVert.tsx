import { useState } from 'react'
import { fmtJourAnnee } from '../../domain/dates'
import { arbreFilVert, bilanFilVert, cheminFilVert, estMasqueDansLArbre, questionsOuvertes } from '../../domain/filVert'
import { questionActive } from '../../domain/questions'
import { libellesAriane } from '../../ui/ariane'
import { useDonnees } from '../../ui/Donnees'
import { Ecran } from '../../ui/Ecran'
import { cheminQuestion } from '../../ui/libelleEcran'
import { useNavigation } from '../../ui/Navigation'
import { Introuvable } from '../bientot/Bientot'
import { LigneContradictions } from '../contradictions/Marques'
import { TaVerite } from '../science/TaVerite'
import { ArbreFilVert } from './Arbre'
import { EncoreOuvertes } from './EncoreOuvertes'
import { useReplis } from './replis'
import { texteBilan } from './textes'
import { guillemets } from '../../ui/texte'

/**
 * Onglet Fil vert (CA-31 à CA-35) : « ce que je pense aujourd'hui », les réponses n°1 de question en question
 * depuis les grandes questions, sur 2 niveaux, puis « N questions plus loin » ; tout déplier / tout replier ;
 * questions encore ouvertes regroupées en fin de liste (« Encore ouvertes (N) », CA-32) ; bilan daté en bas.
 * Ligne « Contradictions (N) » en haut (F6, CA-101), puis « Ta vérité » (CA-S8).
 */
export function FilVert() {
  const etat = useDonnees()
  const { toutDeplier, toutReplier } = useReplis()
  const [annonce, setAnnonce] = useState('')
  const { racines } = arbreFilVert(etat)
  const bilan = bilanFilVert(etat)
  const ouvertes = questionsOuvertes(etat)
  const visibles = racines.filter((n) => !estMasqueDansLArbre(etat, n)).length
  // Date du jour à l'ouverture de l'écran.
  const [aujourdhui] = useState(() => fmtJourAnnee(new Date().toISOString()))

  return (
    <Ecran titre="Fil vert">
      <p className="doux">Ce que je pense aujourd'hui : mes réponses n°1, de question en question.</p>
      {/* Ligne permanente « Contradictions (N) », même à 0 (F6, CA-101) : remplace le bandeau sur cet onglet. */}
      <LigneContradictions />
      {/* Résumé « Ta vérité » (CA-S8, Design D9.6) en haut, sous la ligne des contradictions (CA-31 révisé). */}
      {racines.length > 0 && <TaVerite etat={etat} />}
      {racines.length === 0 ? (
        <div className="note">Pas encore de grande question. Ajoute-en depuis l'Accueil : ton fil vert part de là.</div>
      ) : (
        <>
          {bilan.reponses === 0 && <div className="note">Ton fil vert se remplit quand tu mets une réponse en n°1.</div>}
          {visibles > 0 && (
          <div className="rangee-btn">
            <button
              type="button"
              className="btn"
              onClick={() => {
                toutDeplier()
                setAnnonce('Tout est déplié.')
              }}
            >
              Tout déplier
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                toutReplier()
                setAnnonce('Tout est replié.')
              }}
            >
              Tout replier
            </button>
          </div>
          )}
          <p className="sr" role="status">
            {annonce}
          </p>
          {visibles > 0 && <ArbreFilVert noeuds={racines} niveau={1} libelle="Ton fil vert" />}
          <EncoreOuvertes ouvertes={ouvertes} />
          <p className="fv-bilan">
            Au {aujourdhui} : {texteBilan(bilan.reponses, bilan.jsnp, bilan.pasRepondues)}
          </p>
        </>
      )}
    </Ecran>
  )
}

/**
 * Branche du fil vert (`#/filvert/:id`, CA-31) : la question à son emplacement canonique et 2 niveaux sous elle,
 * avec le fil d'Ariane de son chemin dans le fil vert (le bouton retour remonte).
 */
export function BrancheFilVert({ id }: { id: string }) {
  const etat = useDonnees()
  const { aller } = useNavigation()
  const q = questionActive(etat, id)
  if (!q) return <Introuvable />
  const noeud = arbreFilVert(etat).developpees.get(id)
  const chemin = cheminFilVert(etat, id)
  const ariane = ['Fil vert', ...libellesAriane(etat, chemin.length ? chemin : [id]).slice(1)]

  return (
    <Ecran titre={`Fil vert : ${q.texte}`} titreEnPage>
      <nav className="ariane" aria-label="Fil d'Ariane">
        <ol>
          {ariane.map((a, i) => (
            <li key={i} aria-current={i === ariane.length - 1 ? 'page' : undefined}>
              {a}
            </li>
          ))}
        </ol>
      </nav>
      <h1 className="sr" id="titre-ecran" tabIndex={-1}>
        Fil vert : {q.texte}
      </h1>
      {noeud ? (
        <>
          <ArbreFilVert noeuds={[noeud]} niveau={0} libelle={`Fil vert sous « ${q.texte} »`} />
          <EncoreOuvertes ouvertes={questionsOuvertes(etat, noeud)} />
        </>
      ) : (
        // La n°1 d'une question au-dessus a changé depuis (ou lien ancien) : la branche n'est plus retenue.
        <div className="note">
          <p className="texte-libre">{guillemets(q.texte)} n'est plus dans ton fil vert : une réponse n°1 au-dessus a changé.</p>
          <button type="button" className="btn" onClick={() => aller(cheminQuestion(id))}>
            Ouvrir la question
          </button>
        </div>
      )}
    </Ecran>
  )
}
