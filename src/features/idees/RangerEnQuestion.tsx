import { useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { RACINE, type Idee } from '../../db/types'
import { reponseVivante } from '../../domain/arbre'
import { ErreurAction, nettoyerTexte, rangerIdeeEnQuestion } from '../../domain/actions'
import { texteReponse } from '../../domain/reponses'
import { ChampTexte } from '../../ui/ChampTexte'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { SelecteurReponse } from '../../ui/Selecteur'
import { couper, surUneLigne } from '../../ui/texte'
import { useToast } from '../../ui/Toast'
import { ActionPreciser } from '../question/ActionPreciser'
import { questionCreee } from '../question/preciser'

/**
 * « Ranger en question » depuis une idée (CA-3) : texte pré-rempli, et où la ranger : dans les grandes questions
 * (par défaut) ou en sous-question d'une réponse choisie par recherche. Le texte est gardé pendant le choix.
 */
export function RangerEnQuestion({
  idee,
  onFermer,
  onPreciser,
}: {
  idee: Idee
  onFermer: () => void
  /** F5 (CA-98 a) : « Ranger et préciser avec l'IA » ; appelé avec l'id de la question créée. */
  onPreciser?: (questionId: string) => void
}) {
  const etat = useDonnees()
  const toast = useToast()
  const attendre = useAttendreEtat()
  const id = useId()
  const [texte, setTexte] = useState(idee.texte)
  const [parent, setParent] = useState<string>(RACINE)
  const [choisir, setChoisir] = useState(false)
  const [erreur, setErreur] = useState<string | undefined>()
  const [echec, setEchec] = useState<string | undefined>()
  const champ = useRef<HTMLTextAreaElement>(null)
  const enCours = useRef(false)
  // Réponse supprimée pendant que la feuille était ouverte (autre onglet, import) : retour aux grandes questions.
  const lieu = parent !== RACINE && reponseVivante(etat, parent) ? parent : RACINE

  async function valider(preciser = false) {
    if (enCours.current) return
    if (!nettoyerTexte(texte)) {
      setErreur('À remplir.')
      champ.current?.focus()
      return
    }
    enCours.current = true
    try {
      const e = rangerIdeeEnQuestion(etat, idee.id, texte, undefined, lieu)
      await ecrire(e)
      await attendre(e)
      onFermer()
      toast(lieu === RACINE ? 'Idée rangée en question' : 'Idée rangée en sous-question')
      const q = questionCreee(e)
      if (preciser && q) onPreciser?.(q)
    } catch (e) {
      // Verrou gardé après un succès : la feuille se ferme, un 2e tap avant le nouvel affichage ne doit rien refaire.
      enCours.current = false
      setEchec(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  if (choisir)
    return (
      <SelecteurReponse
        titre="Où la ranger ?"
        onFermer={() => setChoisir(false)}
        onChoisir={(r) => {
          setParent(r)
          setChoisir(false)
        }}
        avant={
          <button
            type="button"
            className="btn btn-plein"
            onClick={() => {
              setParent(RACINE)
              setChoisir(false)
            }}
          >
            Dans mes grandes questions
          </button>
        }
      />
    )

  return (
    <Feuille titre="Ranger en question" onFermer={onFermer} bloquante={texte !== idee.texte || lieu !== RACINE}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void valider()
        }}
      >
        <ChampTexte
          id={`${id}-texte`}
          label="Question"
          requis
          lignes={2}
          focus
          champRef={champ}
          valeur={texte}
          erreur={erreur}
          onChange={(v) => {
            setTexte(v)
            setErreur(undefined)
          }}
        />
        <div>
          <p className="lab" id={`${id}-lieu`}>
            Où la ranger ?
          </p>
          <p className="petit texte-libre" id={`${id}-lieu-valeur`}>
            {lieu === RACINE
              ? "Elle s'ajoute en bas de tes grandes questions."
              : `Elle se range en sous-question de « ${couper(surUneLigne(texteReponse(etat, lieu)), 60)} ».`}
          </p>
          <button
            type="button"
            className="btn"
            aria-describedby={`${id}-lieu ${id}-lieu-valeur`}
            onClick={() => setChoisir(true)}
          >
            {lieu === RACINE ? 'Sous une réponse…' : 'Changer…'}
          </button>
        </div>
        {echec && (
          <p className="erreur-champ" role="alert">
            {echec}
          </p>
        )}
        <div className="rangee-btn">
          <button type="button" className="btn" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="btn btn-principal">
            Ranger
          </button>
        </div>
        {onPreciser && <ActionPreciser verbe="Ranger" id={id} onClick={() => void valider(true)} />}
      </form>
    </Feuille>
  )
}
