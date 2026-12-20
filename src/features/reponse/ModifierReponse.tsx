import { useId, useRef, useState } from 'react'
import { ecrire } from '../../db/ecrire'
import { ErreurAction, modifierReponse, nettoyerTexte } from '../../domain/actions'
import { versionCourante } from '../../domain/reponses'
import { ChampTexte } from '../../ui/ChampTexte'
import { useDonnees } from '../../ui/Donnees'
import { Feuille } from '../../ui/Feuille'
import { useToast } from '../../ui/Toast'

/** Feuille « Modifier la réponse » (CA-24) : une nouvelle version datée, l'ancienne reste intacte. */
export function ModifierReponse({ reponseId, onFermer }: { reponseId: string; onFermer: () => void }) {
  const etat = useDonnees()
  const toast = useToast()
  const id = useId()
  const [initiale] = useState(() => versionCourante(etat, reponseId))
  const [texte, setTexte] = useState(initiale?.texte ?? '')
  const [pourquoi, setPourquoi] = useState(initiale?.pourquoi ?? '')
  const [raison, setRaison] = useState('')
  const [erreurTexte, setErreurTexte] = useState<string | undefined>()
  const [erreur, setErreur] = useState<string | undefined>()
  const champ = useRef<HTMLTextAreaElement>(null)
  const enCours = useRef(false)
  const modifie = texte !== (initiale?.texte ?? '') || pourquoi !== (initiale?.pourquoi ?? '') || raison !== ''

  async function valider() {
    if (enCours.current) return
    if (!nettoyerTexte(texte)) {
      setErreurTexte('À remplir.')
      champ.current?.focus()
      return
    }
    enCours.current = true
    try {
      const ecritures = modifierReponse(etat, reponseId, { texte, pourquoi, raison })
      await ecrire(ecritures)
      onFermer()
      if (ecritures.length) toast('Réponse modifiée')
    } catch (e) {
      // Verrou gardé après un succès : la feuille se ferme, un 2e tap avant le nouvel affichage ne doit rien refaire.
      enCours.current = false
      setErreur(e instanceof ErreurAction ? e.message : 'Pas enregistré. Réessaie.')
    }
  }

  return (
    <Feuille titre="Modifier la réponse" onFermer={onFermer} bloquante={modifie}>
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
        <ChampTexte id={`${id}-pourquoi`} label="Pourquoi j'y crois" valeur={pourquoi} onChange={setPourquoi} />
        <ChampTexte
          id={`${id}-raison`}
          label="Pourquoi ce changement ?"
          lignes={2}
          valeur={raison}
          onChange={setRaison}
          aide="L'ancien texte est gardé dans l'historique."
        />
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
            Enregistrer
          </button>
        </div>
      </form>
    </Feuille>
  )
}
