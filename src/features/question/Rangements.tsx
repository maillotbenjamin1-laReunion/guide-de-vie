/**
 * Feuilles partagées par la vue question et le menu d'une grande question (CA-26 à CA-29) :
 * « Ranger aussi sous… », « Retirer d'ici » quand c'est le dernier endroit, « Supprimer la question ».
 */
import { useRef, useState } from 'react'
import { RACINE } from '../../db/types'
import { parents } from '../../domain/arbre'
import { rangerAussiSous, retraitRangement, suppressionQuestion } from '../../domain/actions'
import { reponsesActives } from '../../domain/classement'
import { texteReponse } from '../../domain/reponses'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { SelecteurReponse } from '../../ui/Selecteur'
import { couper, surUneLigne, guillemets } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { phraseSuppression } from '../accueil/textes'
import { useEcritureControlee } from '../contradictions/ecritureControlee'

import { messageErreur, textesDe, useEcrirePlacement } from './useRangements'
import { useVerrou } from '../../ui/verrou'

/**
 * « Ranger aussi sous… » (CA-26) : choix d'une réponse n'importe où (recherche). Une boucle est refusée avec un
 * message clair (CA-27), puis on peut choisir une autre réponse.
 */
export function RangerAussiSous({ questionId, onFermer }: { questionId: string; onFermer: () => void }) {
  const etat = useDonnees()
  const toast = useToast()
  const ecrireControle = useEcritureControlee()
  const [refus, setRefus] = useState<string | null>(null)
  const enCours = useRef(false)
  // Ses propres réponses (boucle évidente) et les réponses où elle est déjà rangée ne sont pas proposées.
  const exclure = [...reponsesActives(etat, questionId).map((r) => r.id), ...parents(etat, questionId).map((r) => r.parentId)]

  async function choisir(reponseId: string) {
    if (enCours.current) return
    enCours.current = true
    try {
      const e = rangerAussiSous(etat, questionId, reponseId)
      const message = `Rangée aussi sous « ${couper(surUneLigne(texteReponse(etat, reponseId)), 40)} »`
      // Rangée sous une réponse du fil vert, sa n°1 peut y entrer : simulé d'abord (CA-37).
      const issue = await ecrireControle(e, { origine: { type: 'changement' }, message })
      onFermer()
      if (issue === 'ecrit') toast(message)
    } catch (err) {
      // Verrou gardé après un succès : la feuille se ferme, un 2e tap avant le nouvel affichage ne doit rien refaire.
      enCours.current = false
      setRefus(messageErreur(err))
    }
  }

  if (refus)
    return (
      <Feuille titre="Impossible de la ranger ici" onFermer={() => setRefus(null)} centre>
        <p role="alert">{refus}</p>
        <div className="rangee-btn">
          <button type="button" className="btn" onClick={onFermer}>
            Annuler
          </button>
          <button type="button" className="btn btn-principal" data-focus onClick={() => setRefus(null)}>
            Choisir une autre réponse
          </button>
        </div>
      </Feuille>
    )
  return <SelecteurReponse titre="Ranger aussi sous…" exclure={exclure} onChoisir={(id) => void choisir(id)} onFermer={onFermer} />
}

/** Confirmation de suppression d'une question (CA-29) : dit ce qui sera masqué et où iront ses sous-questions. */
export function SupprimerQuestion({
  questionId,
  onFermer,
  onSupprimee,
}: {
  questionId: string
  onFermer: () => void
  /** Après l'écriture (la vue question revient en arrière). */
  onSupprimee?: () => void
}) {
  const etat = useDonnees()
  const toast = useToast()
  const ecrirePlacement = useEcrirePlacement()
  const [echec, setEchec] = useState<string | undefined>()
  const verrou = useVerrou()
  const q = etat.questions.get(questionId)
  if (!q) return null
  let apercu: string[] = []
  try {
    apercu = textesDe(etat, suppressionQuestion(etat, questionId).placees)
  } catch {
    // Question supprimée entre-temps : la feuille se ferme au prochain rendu de l'écran.
  }

  async function supprimer() {
    if (!verrou.prendre()) return // la feuille se ferme : verrou gardé après le succès (double tap)
    try {
      const { issue, message } = await ecrirePlacement(suppressionQuestion(etat, questionId), 'Question supprimée')
      onFermer()
      // « Revoir » a déjà ouvert une autre question : ne pas revenir en arrière.
      if (issue === 'ecrit' || issue === 'averti' || issue === 'garde') onSupprimee?.()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      setEchec(messageErreur(e))
    }
  }

  return (
    <Feuille titre="Supprimer cette question ?" onFermer={onFermer} centre>
      <p>{phraseSuppression(q.texte, reponsesActives(etat, questionId).length, apercu)}</p>
      {echec && (
        <p className="erreur-champ" role="alert">
          {echec}
        </p>
      )}
      <div className="rangee-btn">
        <button type="button" className="btn" data-focus onClick={onFermer}>
          Annuler
        </button>
        <button type="button" className="btn btn-principal btn-danger" onClick={() => void supprimer()}>
          Supprimer
        </button>
      </div>
    </Feuille>
  )
}

/**
 * « Retirer d'ici » (CA-28). Si la question est rangée ailleurs, le retrait est fait tout de suite. Sinon, c'était
 * son dernier endroit : « La mettre dans les grandes questions » ou « Supprimer la question ».
 */
export function RetirerDIci({
  questionId,
  parentId,
  onFermer,
  onRetiree,
}: {
  questionId: string
  parentId: string
  onFermer: () => void
  onRetiree: () => void
}) {
  const etat = useDonnees()
  const toast = useToast()
  const ecrirePlacement = useEcrirePlacement()
  const [echec, setEchec] = useState<string | undefined>()
  const [supprimer, setSupprimer] = useState(false)
  const verrou = useVerrou()
  const q = etat.questions.get(questionId)
  if (!q) return null
  if (supprimer) return <SupprimerQuestion questionId={questionId} onFermer={onFermer} onSupprimee={onRetiree} />

  async function mettreEnGrandesQuestions() {
    if (!verrou.prendre()) return // la feuille se ferme : verrou gardé après le succès (double tap)
    try {
      const { issue, message } = await ecrirePlacement(
        retraitRangement(etat, questionId, parentId, 'grandesQuestions'),
        "Retirée d'ici : elle est dans tes grandes questions",
      )
      onFermer()
      if (issue === 'ecrit' || issue === 'averti' || issue === 'garde') onRetiree()
      if (issue === 'ecrit') toast(message)
    } catch (e) {
      verrou.relacher()
      setEchec(messageErreur(e))
    }
  }

  return (
    <Feuille titre="C'est son dernier endroit" onFermer={onFermer} centre>
      <p>
        {guillemets(couper(surUneLigne(q.texte), 80))} n'est rangée nulle part ailleurs
        {parentId !== RACINE && <> que sous {guillemets(couper(surUneLigne(texteReponse(etat, parentId)), 60))}</>}. Que veux-tu en
        faire ?
      </p>
      {echec && (
        <p className="erreur-champ" role="alert">
          {echec}
        </p>
      )}
      <button type="button" className="btn btn-principal btn-plein" data-focus onClick={() => void mettreEnGrandesQuestions()}>
        La mettre dans les grandes questions
      </button>
      <button type="button" className="btn btn-plein btn-danger" onClick={() => setSupprimer(true)}>
        Supprimer la question…
      </button>
      <button type="button" className="btn btn-plein" onClick={onFermer}>
        Annuler
      </button>
    </Feuille>
  )
}

