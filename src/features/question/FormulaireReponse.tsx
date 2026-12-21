import { useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import type { Idee } from '../../db/types'
import { ajouterReponse, ErreurAction, nettoyerTexte, rangerIdeeEnReponse } from '../../domain/actions'
import { questionActive, questionsPourRanger } from '../../domain/questions'
import { ChampTexte } from '../../ui/ChampTexte'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { couper, surUneLigne, typo } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { aideCaseN1, caseN1ParDefaut, messageAjout } from './caseN1'

interface Props {
  /** Question visée (« + Ajouter une réponse »). Absente pour une idée : on choisit la question. */
  questionId?: string
  /** Idée à ranger en réponse (CA-3) : texte pré-rempli, choix de la question. */
  idee?: Idee
  onFermer: () => void
}

/**
 * Feuille « Nouvelle réponse » / « Ranger en réponse » (CA-19, CA-3, Design D7) :
 * texte, « Pourquoi j'y crois » facultatif, case « C'est ma réponse n°1 ».
 */
export function FormulaireReponse({ questionId, idee, onFermer }: Props) {
  const etat = useDonnees()
  const toast = useToast()
  const id = useId()
  const initial = idee?.texte ?? ''
  const [texte, setTexte] = useState(initial)
  const [pourquoi, setPourquoi] = useState('')
  const [qid, setQid] = useState(questionId ?? '')
  const [coche, setCoche] = useState(() => (questionId ? caseN1ParDefaut(etat, questionId) : false))
  const [erreurTexte, setErreurTexte] = useState<string | undefined>()
  const [erreurQuestion, setErreurQuestion] = useState(false)
  const [erreur, setErreur] = useState<string | undefined>()
  const champ = useRef<HTMLTextAreaElement>(null)
  const choix = useRef<HTMLSelectElement>(null)
  const enCours = useRef(false)

  const question = qid ? questionActive(etat, qid) : undefined
  const questions = idee ? questionsPourRanger(etat) : []

  async function valider() {
    if (enCours.current) return
    const vide = !nettoyerTexte(texte)
    setErreurTexte(vide ? 'À remplir.' : undefined)
    setErreurQuestion(!qid)
    if (vide) return champ.current?.focus()
    if (!qid) return choix.current?.focus()
    enCours.current = true
    const p = { texte, pourquoi, enN1: coche }
    const message = messageAjout(etat, qid, coche, idee ? 'Rangée' : 'Ajoutée')
    try {
      await ecrire(idee ? rangerIdeeEnReponse(etat, idee.id, qid, p) : ajouterReponse(etat, qid, p))
      onFermer()
      toast(message)
    } catch (e) {
      // Verrou gardé après un succès : la feuille se ferme, un 2e tap avant le nouvel affichage ne doit rien refaire.
      enCours.current = false
      setErreur(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  return (
    <Feuille
      titre={idee ? 'Ranger en réponse' : 'Nouvelle réponse'}
      onFermer={onFermer}
      bloquante={texte !== initial || pourquoi !== ''}
    >
      {!idee && question && <p className="petit doux texte-libre">{typo(question.texte)}</p>}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void valider()
        }}
      >
        <ChampTexte
          id={`${id}-texte`}
          label="Réponse"
          requis
          lignes={2}
          focus
          champRef={champ}
          valeur={texte}
          erreur={erreurTexte}
          onChange={(v) => {
            setTexte(v)
            setErreurTexte(undefined)
          }}
        />
        {idee && (
          <div>
            <label className="lab" htmlFor={`${id}-q`}>
              Elle répond à :
            </label>
            <select
              id={`${id}-q`}
              ref={choix}
              className="champ"
              value={qid}
              aria-invalid={erreurQuestion}
              aria-describedby={erreurQuestion ? `${id}-q-erreur` : undefined}
              onChange={(e) => {
                setQid(e.target.value)
                setErreurQuestion(false)
                // La case suit la règle de la question choisie (cochée si elle n'a encore aucune réponse).
                setCoche(e.target.value ? caseN1ParDefaut(etat, e.target.value) : false)
              }}
            >
              <option value="">Choisis une question…</option>
              {questions.map((q) => (
                <option key={q.id} value={q.id}>
                  {couper(surUneLigne(q.texte), 70)}
                </option>
              ))}
            </select>
            {erreurQuestion && (
              <p className="erreur-champ" id={`${id}-q-erreur`}>
                Choisis une question.
              </p>
            )}
          </div>
        )}
        <ChampTexte id={`${id}-pourquoi`} label="Pourquoi j'y crois" valeur={pourquoi} onChange={setPourquoi} />
        {qid && (
          <div>
            <label className="case case-n1">
              <input
                type="checkbox"
                checked={coche}
                aria-describedby={`${id}-n1-aide`}
                onChange={(e) => setCoche(e.target.checked)}
              />
              <span className="lq">C'est ma réponse n°1</span>
            </label>
            <p className="petit doux aide-case" id={`${id}-n1-aide`}>
              {aideCaseN1(etat, qid, coche)}
            </p>
          </div>
        )}
        {erreur && (
          <p className="erreur-champ" role="alert">
            {erreur}
          </p>
        )}
        <div className="rangee-btn">
          <button type="button" className="btn" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="btn btn-principal">
            {idee ? 'Ranger' : 'Ajouter'}
          </button>
        </div>
      </form>
    </Feuille>
  )
}
