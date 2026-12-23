import { useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { ErreurAction, nettoyerTexte } from '../../domain/actions'
import type { Ecritures, Etat } from '../../domain/etat'
import { ChampTexte } from '../../ui/ChampTexte'
import { useAttendreEtat, useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { useToast } from '../../ui/Toast'
import { ActionPreciser } from './ActionPreciser'
import { questionCreee } from './preciser'

interface Props {
  titre: string
  bouton: string
  initial?: string
  /** Phrase sous le champ (où la question sera rangée…). */
  note?: string
  action: (etat: Etat, texte: string) => Ecritures
  messageOk: string
  onFermer: () => void
  /**
   * F5 (CA-98 a, DP6) : action texte « {verbe} et préciser avec l'IA » sous la rangée Annuler / principal ; même
   * validation et même écriture, puis appelé avec l'id de la question créée (après la fermeture et le toast).
   */
  onPreciser?: (questionId: string) => void
}

/** Feuille à un champ « Question » : nouvelle grande question, renommer, ranger une idée en question. */
export function FormulaireQuestion({ titre, bouton, initial = '', note, action, messageOk, onFermer, onPreciser }: Props) {
  const etat = useDonnees()
  const toast = useToast()
  const attendre = useAttendreEtat()
  const [texte, setTexte] = useState(initial)
  const [erreur, setErreur] = useState<string | undefined>()
  const [echec, setEchec] = useState(false)
  const champ = useRef<HTMLTextAreaElement>(null)
  const enCours = useRef(false)
  const id = useId()

  async function valider(preciser = false) {
    if (enCours.current) return
    if (!nettoyerTexte(texte)) {
      setErreur('À remplir.')
      champ.current?.focus()
      return
    }
    enCours.current = true
    try {
      const e = action(etat, texte)
      await ecrire(e)
      await attendre(e)
      onFermer()
      toast(messageOk)
      const q = questionCreee(e)
      if (preciser && q) onPreciser?.(q)
    } catch (e) {
      // Verrou gardé après un succès : la feuille se ferme, un 2e tap avant le nouvel affichage ne doit rien refaire.
      enCours.current = false
      if (e instanceof ErreurAction) setErreur(e.message)
      else setEchec(true)
    }
  }

  return (
    <Feuille titre={titre} onFermer={onFermer} bloquante={texte !== initial}>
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
        {note && <p className="petit doux">{note}</p>}
        {echec && (
          <p className="erreur-champ" role="alert">
            Pas enregistré. Réessaie.
          </p>
        )}
        <div className="rangee-btn">
          <button type="button" className="btn" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="btn btn-principal">
            {bouton}
          </button>
        </div>
        {onPreciser && <ActionPreciser verbe={bouton} id={id} onClick={() => void valider(true)} />}
      </form>
    </Feuille>
  )
}
